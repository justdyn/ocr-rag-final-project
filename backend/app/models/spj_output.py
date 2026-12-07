"""Versioned SPJ package outputs (xlsx/docx/pdf) delivered as a chat message.

Files live under ``<data_dir>/spj_outputs/{draft_id}/v{version}/`` and are never ``file`` rows or
``knowledge_file`` members, so they can never be retrieved by RAG. Paths are stored relative to
``data_dir``.
"""

from sqlalchemy import BigInteger, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


def _fk(table: str, **kwargs) -> Mapped[str]:
    return mapped_column(String(36), ForeignKey(f"{table}.id", ondelete="CASCADE"), nullable=False, **kwargs)


class SpjOutput(Base):
    __tablename__ = "spj_output"
    __table_args__ = (UniqueConstraint("draft_id", "version", name="uq_spj_output_draft_version"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    draft_id: Mapped[str] = _fk("spj_draft", index=True)
    conversation_id: Mapped[str] = _fk("conversation", index=True)
    message_id: Mapped[str] = _fk("message", unique=True)
    owner_id: Mapped[str] = _fk("user", index=True)
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[int] = mapped_column(BigInteger, nullable=False)
    xlsx_path: Mapped[str] = mapped_column(String(512), nullable=False)
    xlsx_size: Mapped[int] = mapped_column(BigInteger, nullable=False)
    xlsx_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    docx_path: Mapped[str] = mapped_column(String(512), nullable=False)
    docx_size: Mapped[int] = mapped_column(BigInteger, nullable=False)
    docx_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    pdf_path: Mapped[str] = mapped_column(String(512), nullable=False)
    pdf_size: Mapped[int] = mapped_column(BigInteger, nullable=False)
    pdf_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
