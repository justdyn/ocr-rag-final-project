"""Add spj_output: versioned xlsx/docx/pdf packages linked to an assistant chat message.

Revision ID: 009_spj_output
Revises: 008_spj_conversation
"""

import sqlalchemy as sa
from alembic import op

revision = "009_spj_output"
down_revision = "008_spj_conversation"
branch_labels = None
depends_on = None


def _fk(table: str) -> sa.ForeignKey:
    return sa.ForeignKey(f"{table}.id", ondelete="CASCADE")


def upgrade() -> None:
    columns = [
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("draft_id", sa.String(36), _fk("spj_draft"), nullable=False),
        sa.Column("conversation_id", sa.String(36), _fk("conversation"), nullable=False),
        sa.Column("message_id", sa.String(36), _fk("message"), nullable=False),
        sa.Column("owner_id", sa.String(36), _fk("user"), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.BigInteger(), nullable=False),
    ]
    for kind in ("xlsx", "docx", "pdf"):
        columns += [
            sa.Column(f"{kind}_path", sa.String(512), nullable=False),
            sa.Column(f"{kind}_size", sa.BigInteger(), nullable=False),
            sa.Column(f"{kind}_sha256", sa.String(64), nullable=False),
        ]
    op.create_table("spj_output", *columns,
                    sa.UniqueConstraint("draft_id", "version", name="uq_spj_output_draft_version"),
                    sa.UniqueConstraint("message_id", name="uq_spj_output_message"))
    for column in ("draft_id", "conversation_id", "owner_id"):
        op.create_index(f"ix_spj_output_{column}", "spj_output", [column])


def downgrade() -> None:
    for column in ("owner_id", "conversation_id", "draft_id"):
        op.drop_index(f"ix_spj_output_{column}", table_name="spj_output")
    op.drop_table("spj_output")
