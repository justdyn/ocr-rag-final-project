from __future__ import annotations

import asyncio
import base64

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

import app.models  # noqa: F401
from app.core.config import get_settings
from app.core.database import Base
from app.models.llm_config import LlmConfig
from app.services.llm_key_crypto import decrypt_stored_key, encrypt_stored_key
from scripts.rotate_llm_kek import rotate


def test_rotation_dry_run_failure_success_and_retry(tmp_path, monkeypatch):
    async def run() -> None:
        path = tmp_path / "rotation.sqlite3"
        url = f"sqlite+aiosqlite:///{path.as_posix()}"
        monkeypatch.setenv("DATABASE_URL", url)
        monkeypatch.setenv("LLM_KEK", base64.b64encode(b"o" * 32).decode())
        monkeypatch.setenv("LLM_KEK_ID", "old")
        get_settings.cache_clear()
        engine = create_async_engine(url)
        async with engine.begin() as connection:
            await connection.run_sync(Base.metadata.create_all)
        Session = async_sessionmaker(engine, expire_on_commit=False)
        encrypted = encrypt_stored_key("rotation-test-value", row_id="default")
        async with Session() as db:
            db.add(LlmConfig(id="default", **encrypted, llm_base_url=None,
                llm_model=None, updated_at=1))
            await db.commit()
        monkeypatch.setenv("LLM_KEK", base64.b64encode(b"n" * 32).decode())
        monkeypatch.setenv("LLM_KEK_ID", "new")
        monkeypatch.setenv("LLM_KEK_OLD", base64.b64encode(b"o" * 32).decode())
        monkeypatch.setenv("LLM_KEK_OLD_ID", "old")
        get_settings.cache_clear()
        async with Session() as db:
            before = await db.scalar(select(LlmConfig))
            original_ciphertext = before.api_key_ciphertext
            original_wrapped = before.api_key_wrapped_dek

        monkeypatch.setenv("LLM_KEK_OLD", base64.b64encode(b"x" * 32).decode())
        with pytest.raises(ValueError, match="Old KEK cannot decrypt"):
            await rotate()
        async with Session() as db:
            unchanged = await db.scalar(select(LlmConfig))
            assert unchanged.api_key_wrapped_dek == original_wrapped
            assert unchanged.api_key_kek_id == "old"

        monkeypatch.setenv("LLM_KEK_OLD", base64.b64encode(b"o" * 32).decode())
        assert await rotate(dry_run=True) == "dry run valid"
        async with Session() as db:
            unchanged = await db.scalar(select(LlmConfig))
            assert unchanged.api_key_wrapped_dek == original_wrapped
            assert unchanged.api_key_ciphertext == original_ciphertext

        async with engine.begin() as connection:
            await connection.exec_driver_sql(
                "CREATE TRIGGER fail_llm_key_rotation BEFORE UPDATE ON llm_config "
                "BEGIN SELECT RAISE(ABORT, 'forced update failure'); END"
            )
        with pytest.raises(Exception, match="forced update failure"):
            await rotate()
        async with Session() as db:
            unchanged = await db.scalar(select(LlmConfig))
            assert unchanged.api_key_wrapped_dek == original_wrapped
            assert unchanged.api_key_kek_id == "old"
        async with engine.begin() as connection:
            await connection.exec_driver_sql("DROP TRIGGER fail_llm_key_rotation")

        assert await rotate() == "rotated"
        monkeypatch.delenv("LLM_KEK_OLD", raising=False)
        monkeypatch.delenv("LLM_KEK_OLD_ID", raising=False)
        assert await rotate() == "already rotated"
        async with Session() as db:
            record = await db.scalar(select(LlmConfig))
            assert record.api_key_kek_id == "new"
            assert record.api_key_wrapped_dek != original_wrapped
            assert record.api_key_ciphertext == original_ciphertext
            assert decrypt_stored_key({
                "api_key_ciphertext": record.api_key_ciphertext,
                "api_key_iv": record.api_key_iv,
                "api_key_auth_tag": record.api_key_auth_tag,
                "api_key_wrapped_dek": record.api_key_wrapped_dek,
                "api_key_kek_id": record.api_key_kek_id,
            }, row_id="default") == "rotation-test-value"
        await engine.dispose()
        get_settings.cache_clear()

    asyncio.run(run())
