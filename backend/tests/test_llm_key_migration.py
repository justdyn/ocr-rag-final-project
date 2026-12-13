from __future__ import annotations

import base64
import sqlite3
from contextlib import closing

import pytest
from alembic import command
from alembic.config import Config

from app.core import config as settings_module
from app.services.llm_key_crypto import decrypt_stored_key, get_settings


def _alembic() -> Config:
    return Config("alembic.ini")


def test_migration_encrypts_legacy_key_and_downgrade_never_restores_it(tmp_path, monkeypatch):
    path = tmp_path / "legacy-llm.sqlite3"
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{path.as_posix()}")
    monkeypatch.setenv("LLM_KEK", base64.b64encode(b"m" * 32).decode())
    monkeypatch.setenv("LLM_KEK_ID", "migration-kek-v1")
    get_settings.cache_clear()
    monkeypatch.setattr(settings_module, "get_settings", settings_module.get_settings.__wrapped__)
    command.upgrade(_alembic(), "010_document_chunk_page")
    with closing(sqlite3.connect(path)) as db:
        secret = "sk-legacy-secret-5831"
        db.execute("UPDATE llm_config SET llm_api_key=? WHERE id='default'", (secret,))
        db.commit()
        command.upgrade(_alembic(), "head")
        columns = {row[1] for row in db.execute("PRAGMA table_info(llm_config)")}
        assert "llm_api_key" not in columns
        row = db.execute(
            "SELECT api_key_ciphertext, api_key_iv, api_key_auth_tag, api_key_wrapped_dek, api_key_kek_id "
            "FROM llm_config WHERE id='default'"
        ).fetchone()
        assert row and all(row)
        assert secret.encode() not in row[0]
        assert decrypt_stored_key(
            dict(zip(
                ("api_key_ciphertext", "api_key_iv", "api_key_auth_tag", "api_key_wrapped_dek", "api_key_kek_id"),
                row,
            )),
            row_id="default",
        ) == secret
        command.downgrade(_alembic(), "010_document_chunk_page")
        assert db.execute("SELECT llm_api_key FROM llm_config WHERE id='default'").fetchone() == (None,)
    get_settings.cache_clear()


def test_legacy_migration_fails_without_kek(tmp_path, monkeypatch):
    path = tmp_path / "missing-kek.sqlite3"
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{path.as_posix()}")
    monkeypatch.delenv("LLM_KEK", raising=False)
    monkeypatch.delenv("LLM_KEK_ID", raising=False)
    get_settings.cache_clear()
    monkeypatch.setattr(settings_module, "get_settings", settings_module.get_settings.__wrapped__)
    command.upgrade(_alembic(), "010_document_chunk_page")
    with closing(sqlite3.connect(path)) as db:
        db.execute("UPDATE llm_config SET llm_api_key='sk-existing-secret' WHERE id='default'")
        db.commit()
    with pytest.raises(Exception, match="storage encryption is not configured"):
        command.upgrade(_alembic(), "head")
    with closing(sqlite3.connect(path)) as db:
        columns = {row[1] for row in db.execute("PRAGMA table_info(llm_config)")}
        assert "llm_api_key" in columns
        assert "api_key_ciphertext" not in columns
    monkeypatch.setenv("LLM_KEK", base64.b64encode(b"r" * 32).decode())
    monkeypatch.setenv("LLM_KEK_ID", "retry-kek-v1")
    get_settings.cache_clear()
    command.upgrade(_alembic(), "head")
    get_settings.cache_clear()
