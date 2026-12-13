"""Default-off OCR egress controls and per-file vision consent."""

import sqlalchemy as sa
from alembic import op

revision = "012_ocr_privacy"
down_revision = "011_encrypted_llm_key"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for name in ("text_correction_enabled", "vision_fallback_enabled"):
        op.add_column("llm_config", sa.Column(name, sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("file", sa.Column("vision_consent_by", sa.String(36)))
    op.add_column("file", sa.Column("vision_consent_at", sa.BigInteger()))


def downgrade() -> None:
    with op.batch_alter_table("file") as batch:
        batch.drop_column("vision_consent_at")
        batch.drop_column("vision_consent_by")
    with op.batch_alter_table("llm_config") as batch:
        batch.drop_column("vision_fallback_enabled")
        batch.drop_column("text_correction_enabled")
