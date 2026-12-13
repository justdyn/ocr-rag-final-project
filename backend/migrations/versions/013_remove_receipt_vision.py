"""Remove receipt image settings and consent."""

import sqlalchemy as sa
from alembic import op

revision = "013_remove_receipt_vision"
down_revision = "012_ocr_privacy"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE llm_config DROP COLUMN vision_fallback_enabled")
    op.execute("ALTER TABLE file DROP COLUMN vision_consent_by")
    op.execute("ALTER TABLE file DROP COLUMN vision_consent_at")


def downgrade() -> None:
    op.add_column(
        "llm_config",
        sa.Column("vision_fallback_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column("file", sa.Column("vision_consent_by", sa.String(36)))
    op.add_column("file", sa.Column("vision_consent_at", sa.BigInteger()))
