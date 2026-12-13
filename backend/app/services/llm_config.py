"""Resolve runtime LLM settings and encrypt admin key writes."""

from __future__ import annotations

import time
from dataclasses import dataclass, field

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.sqlite import run_with_lock_retry
from app.models.llm_config import LlmConfig, LlmEnvelopeNonce
from app.services.llm_key_crypto import decrypt_stored_key, encrypt_stored_key, nonce_digest


@dataclass(frozen=True)
class ResolvedLLMSettings:
    api_key: str | None = field(repr=False)
    base_url: str
    model: str
    timeout_seconds: float
    source: str


async def resolve_llm_settings(db: AsyncSession) -> ResolvedLLMSettings:
    """Decrypt the shared key only while preparing an LLM call."""
    settings = get_settings()
    result = await db.execute(select(LlmConfig).where(LlmConfig.id == "default"))
    row = result.scalar_one_or_none()

    if row is None:
        api_key = settings.llm_api_key
        base_url = settings.llm_base_url
        model = settings.llm_model
        source = "env"
    else:
        encrypted = row.api_key_ciphertext is not None
        api_key = (
            decrypt_stored_key(
                {
                    "api_key_ciphertext": row.api_key_ciphertext,
                    "api_key_iv": row.api_key_iv,
                    "api_key_auth_tag": row.api_key_auth_tag,
                    "api_key_wrapped_dek": row.api_key_wrapped_dek,
                    "api_key_kek_id": row.api_key_kek_id,
                },
                row_id=row.id,
                settings=settings,
            )
            if encrypted
            else settings.llm_api_key
        )
        base_url = row.llm_base_url or settings.llm_base_url
        model = row.llm_model or settings.llm_model
        source = "db" if encrypted or row.llm_base_url or row.llm_model else "env"

    return ResolvedLLMSettings(
        api_key=api_key,
        base_url=base_url.rstrip("/"),
        model=model,
        timeout_seconds=settings.llm_timeout_seconds,
        source=source,
    )


async def update_llm_config(
    db: AsyncSession,
    *,
    api_key: str | None,
    base_url: str | None,
    model: str | None,
    nonce: str | None = None,
    text_correction_enabled: bool | None = None,
) -> LlmConfig:
    """Encrypt a provided key, update ordinary settings and consume its nonce atomically."""
    row: LlmConfig | None = None

    async def write() -> None:
        nonlocal row
        result = await db.execute(select(LlmConfig).where(LlmConfig.id == "default"))
        row = result.scalar_one_or_none()
        if row is None:
            row = LlmConfig(id="default", llm_base_url=None, llm_model=None, updated_at=0)
            db.add(row)

        if api_key is not None:
            if api_key:
                for name, value in encrypt_stored_key(api_key, row_id=row.id).items():
                    setattr(row, name, value)
            else:
                row.api_key_ciphertext = None
                row.api_key_iv = None
                row.api_key_auth_tag = None
                row.api_key_wrapped_dek = None
                row.api_key_kek_id = None
                row.api_key_last4 = None
                row.api_key_provider = None
        if base_url is not None:
            row.llm_base_url = base_url.strip() or None
        if model is not None:
            row.llm_model = model.strip() or None
        if text_correction_enabled is not None:
            row.text_correction_enabled = text_correction_enabled
        if nonce is not None:
            now = int(time.time())
            ttl = get_settings().llm_envelope_ttl_seconds
            await db.execute(
                delete(LlmEnvelopeNonce).where(LlmEnvelopeNonce.created_at < now - ttl * 2)
            )
            db.add(LlmEnvelopeNonce(nonce_hash=nonce_digest(nonce), created_at=now))

        row.updated_at = int(time.time())
        await db.commit()
        await db.refresh(row)

    await run_with_lock_retry(db, write)
    assert row is not None
    return row


async def get_llm_config_row(db: AsyncSession) -> LlmConfig | None:
    result = await db.execute(select(LlmConfig).where(LlmConfig.id == "default"))
    return result.scalar_one_or_none()
