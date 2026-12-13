"""Encrypt the shared LLM key and add single-use envelope nonces."""

from __future__ import annotations

from typing import Sequence

import sqlalchemy as sa
from alembic import op

from app.services.llm_key_crypto import encrypt_legacy_key

revision: str = "011_encrypted_llm_key"
down_revision: str | None = "010_document_chunk_page"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    legacy_keys = [
        (row["id"], encrypt_legacy_key(row["llm_api_key"], row_id=row["id"]))
        for row in bind.execute(
            sa.text("SELECT id, llm_api_key FROM llm_config WHERE llm_api_key IS NOT NULL")
        ).mappings()
        if row["llm_api_key"]
    ]

    op.add_column("llm_config", sa.Column("api_key_ciphertext", sa.LargeBinary(), nullable=True))
    op.add_column("llm_config", sa.Column("api_key_iv", sa.LargeBinary(), nullable=True))
    op.add_column("llm_config", sa.Column("api_key_auth_tag", sa.LargeBinary(), nullable=True))
    op.add_column("llm_config", sa.Column("api_key_wrapped_dek", sa.LargeBinary(), nullable=True))
    op.add_column("llm_config", sa.Column("api_key_kek_id", sa.String(length=64), nullable=True))
    op.add_column("llm_config", sa.Column("api_key_last4", sa.String(length=4), nullable=True))
    op.add_column("llm_config", sa.Column("api_key_provider", sa.String(length=64), nullable=True))
    op.create_table(
        "llm_envelope_nonce",
        sa.Column("nonce_hash", sa.String(length=64), primary_key=True),
        sa.Column("created_at", sa.BigInteger(), nullable=False),
    )
    op.create_index(
        "ix_llm_envelope_nonce_created_at", "llm_envelope_nonce", ["created_at"]
    )

    for row_id, encrypted in legacy_keys:
        bind.execute(
            sa.text(
                "UPDATE llm_config SET api_key_ciphertext=:ciphertext, api_key_iv=:iv, "
                "api_key_auth_tag=:tag, api_key_wrapped_dek=:wrapped, api_key_kek_id=:kek_id, "
                "api_key_last4=:last4, api_key_provider=:provider WHERE id=:id"
            ),
            {
                "ciphertext": encrypted["api_key_ciphertext"],
                "iv": encrypted["api_key_iv"],
                "tag": encrypted["api_key_auth_tag"],
                "wrapped": encrypted["api_key_wrapped_dek"],
                "kek_id": encrypted["api_key_kek_id"],
                "last4": encrypted["api_key_last4"],
                "provider": encrypted["api_key_provider"],
                "id": row_id,
            },
        )

    with op.batch_alter_table("llm_config") as batch:
        batch.drop_column("llm_api_key")


def downgrade() -> None:
    # Rollback restores the old schema, but intentionally never restores plaintext keys.
    with op.batch_alter_table("llm_config") as batch:
        batch.add_column(sa.Column("llm_api_key", sa.Text(), nullable=True))
        batch.drop_column("api_key_ciphertext")
        batch.drop_column("api_key_iv")
        batch.drop_column("api_key_auth_tag")
        batch.drop_column("api_key_wrapped_dek")
        batch.drop_column("api_key_kek_id")
        batch.drop_column("api_key_last4")
        batch.drop_column("api_key_provider")
    op.drop_index("ix_llm_envelope_nonce_created_at", table_name="llm_envelope_nonce")
    op.drop_table("llm_envelope_nonce")
