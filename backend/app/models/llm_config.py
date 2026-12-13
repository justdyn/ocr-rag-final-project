"""Runtime LLM configuration override (Phase A). Single row, id="default"."""

from __future__ import annotations

from typing import TYPE_CHECKING

from sqlalchemy import BigInteger, LargeBinary, String, false
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

if TYPE_CHECKING:
    pass


class LlmConfig(Base):
    __tablename__ = "llm_config"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    api_key_ciphertext: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    api_key_iv: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    api_key_auth_tag: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    api_key_wrapped_dek: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    api_key_kek_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    api_key_last4: Mapped[str | None] = mapped_column(String(4), nullable=True)
    api_key_provider: Mapped[str | None] = mapped_column(String(64), nullable=True)
    llm_base_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    text_correction_enabled: Mapped[bool] = mapped_column(default=False, server_default=false())
    llm_model: Mapped[str | None] = mapped_column(String(128), nullable=True)
    updated_at: Mapped[int] = mapped_column(BigInteger, nullable=False)


class LlmEnvelopeNonce(Base):
    __tablename__ = "llm_envelope_nonce"

    nonce_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    created_at: Mapped[int] = mapped_column(BigInteger, nullable=False, index=True)
