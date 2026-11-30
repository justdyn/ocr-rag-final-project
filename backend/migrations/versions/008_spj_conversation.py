"""Bind new SPJ drafts to their originating chat."""

import sqlalchemy as sa
from alembic import op

revision = "008_spj_conversation"
down_revision = "007_llm_config"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("spj_draft") as batch:
        batch.add_column(sa.Column("conversation_id", sa.String(36), nullable=True))
        batch.create_foreign_key(
            "fk_spj_draft_conversation", "conversation", ["conversation_id"], ["id"],
            ondelete="CASCADE",
        )
        batch.create_unique_constraint("uq_spj_draft_conversation", ["conversation_id"])


def downgrade() -> None:
    with op.batch_alter_table("spj_draft") as batch:
        batch.drop_constraint("uq_spj_draft_conversation", type_="unique")
        batch.drop_constraint("fk_spj_draft_conversation", type_="foreignkey")
        batch.drop_column("conversation_id")
