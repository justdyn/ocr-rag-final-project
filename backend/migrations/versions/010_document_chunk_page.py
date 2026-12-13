"""Add optional page provenance to document chunks."""

from alembic import op
import sqlalchemy as sa

revision = "010_document_chunk_page"
down_revision = "009_spj_output"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("document_chunk", sa.Column("page", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("document_chunk", "page")
