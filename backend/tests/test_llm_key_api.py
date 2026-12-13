from __future__ import annotations

import asyncio
import base64
import os
import time

import httpx
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

import app.models  # noqa: F401
from app.core import llm_key_rate_limit
from app.core.config import Settings, get_settings
from app.core.database import Base, get_db
from app.core.sqlite import attach_sqlite_pragmas, sqlite_connect_args
from app.dependencies.auth import get_current_user
from app.models.llm_config import LlmConfig
from app.models.user import User
from app.tensho import create_app


def _envelope(private_key, plaintext: str, *, user_id: str, nonce: str) -> dict:
    aes_key = AESGCM.generate_key(bit_length=256)
    iv = os.urandom(12)
    aad = f"llm_config|openai-compatible|{user_id}".encode()
    ciphertext = AESGCM(aes_key).encrypt(iv, plaintext.encode(), aad)
    wrapped = private_key.public_key().encrypt(
        aes_key,
        padding.OAEP(
            mgf=padding.MGF1(algorithm=hashes.SHA256()),
            algorithm=hashes.SHA256(),
            label=None,
        ),
    )
    return {
        "kid": "api-test-v1",
        "provider": "openai-compatible",
        "wrappedKey": base64.b64encode(wrapped).decode(),
        "iv": base64.b64encode(iv).decode(),
        "ciphertext": base64.b64encode(ciphertext).decode(),
        "ts": int(time.time() * 1000),
        "nonce": nonce,
    }


def test_admin_key_api_stores_envelope_only_and_rejects_plaintext_replay_and_non_admin(tmp_path, monkeypatch, caplog):
    async def run() -> None:
        llm_key_rate_limit._windows.clear()
        private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        pem = private_key.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        ).decode()
        monkeypatch.setenv("LLM_KEY_RSA_PRIVATE_KEY", pem)
        monkeypatch.setenv("LLM_KEY_RSA_KID", "api-test-v1")
        monkeypatch.setenv("LLM_KEK", base64.b64encode(b"z" * 32).decode())
        monkeypatch.setenv("LLM_KEK_ID", "test-kek-v1")
        monkeypatch.setenv("LLM_API_KEY", "")
        monkeypatch.setenv("TRUST_PROXY_HEADERS", "true")
        get_settings.cache_clear()

        db_url = f"sqlite+aiosqlite:///{tmp_path / 'keys.sqlite3'}"
        sqlite_settings = Settings(database_url=db_url, sqlite_busy_timeout_ms=8000)
        engine = create_async_engine(
            db_url,
            connect_args=sqlite_connect_args(sqlite_settings),
        )
        attach_sqlite_pragmas(engine, sqlite_settings)
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
            await conn.execute(
                LlmConfig.__table__.insert().values(
                    id="default", llm_base_url=None, llm_model=None, updated_at=0
                )
            )
        Session = async_sessionmaker(engine, expire_on_commit=False)
        admin = User(id="admin-1", name="Admin", email="admin@test", role="admin", created_at=1, updated_at=1)
        regular = User(id="user-1", name="User", email="user@test", role="user", created_at=1, updated_at=1)
        app = create_app()
        current = {"user": admin}

        async def override_db():
            async with Session() as db:
                yield db

        async def override_user():
            return current["user"]

        app.dependency_overrides[get_db] = override_db
        app.dependency_overrides[get_current_user] = override_user
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            public = await client.get("/api/admin/llm-config/public-key")
            assert public.status_code == 200
            assert public.json()["userId"] == admin.id

            secret = "sk-flow-test-secret-4382"
            envelope = _envelope(private_key, secret, user_id=admin.id, nonce="1" * 32)
            saved = await client.put("/api/admin/llm-config", json={
                "api_key_envelope": envelope,
                "text_correction_enabled": True,
            })
            assert saved.status_code == 200
            payload = saved.json()
            assert payload["has_key"] is True
            assert payload["api_key_last4"] == "4382"
            assert secret not in saved.text
            fetched = await client.get("/api/admin/llm-config")
            assert fetched.status_code == 200
            assert fetched.json()["api_key_last4"] == "4382"
            assert fetched.json()["text_correction_enabled"] is True
            assert "vision_fallback_enabled" not in fetched.json()
            assert "api_key" not in fetched.json()
            assert secret not in fetched.text
            async with Session() as db:
                row = await db.scalar(select(LlmConfig).where(LlmConfig.id == "default"))
                assert row is not None and row.api_key_ciphertext is not None
                assert secret.encode() not in row.api_key_ciphertext
                from app.services.llm_config import resolve_llm_settings

                resolved = await resolve_llm_settings(db)
                assert resolved.api_key == secret
                assert secret not in repr(resolved)
                connection = await db.connection()
                assert (await connection.exec_driver_sql("PRAGMA journal_mode")).scalar() == "wal"
                assert (await connection.exec_driver_sql("PRAGMA busy_timeout")).scalar() == 8000
            assert secret not in caplog.text

            replay = await client.put("/api/admin/llm-config", json={"api_key_envelope": envelope})
            assert replay.status_code == 409
            plaintext = await client.put("/api/admin/llm-config", json={"api_key": secret})
            assert plaintext.status_code == 422
            assert secret not in plaintext.text
            oversized = await client.put(
                "/api/admin/llm-config", content=b" " * (16 * 1024 + 1)
            )
            assert oversized.status_code == 413

            current["user"] = regular
            assert (await client.get("/api/admin/llm-config/public-key")).status_code == 403
            assert (await client.put("/api/admin/llm-config", json={"model": "x"})).status_code == 403
            current["user"] = admin

            concurrent_envelope = _envelope(
                private_key, secret, user_id=admin.id, nonce="2" * 32
            )
            outcomes = await asyncio.gather(*(
                client.put("/api/admin/llm-config", json={"api_key_envelope": concurrent_envelope})
                for _ in range(2)
            ))
            assert sorted(response.status_code for response in outcomes) == [200, 409]

            distinct = [
                _envelope(private_key, secret, user_id=admin.id, nonce=str(i) * 32)
                for i in (3, 4)
            ]
            outcomes = await asyncio.gather(*(
                client.put("/api/admin/llm-config", json={"api_key_envelope": value})
                for value in distinct
            ))
            assert [response.status_code for response in outcomes] == [200, 200]
            async with Session() as db:
                row = await db.scalar(select(LlmConfig).where(LlmConfig.id == "default"))
                assert row is not None and row.api_key_kek_id == "test-kek-v1"
                assert (await resolve_llm_settings(db)).api_key == secret

            rate_ip = {"X-Real-IP": "198.51.100.4"}
            for _ in range(10):
                assert (await client.get(
                    "/api/admin/llm-config/public-key", headers=rate_ip
                )).status_code == 200
            limited = await client.get("/api/admin/llm-config/public-key", headers=rate_ip)
            assert limited.status_code == 429
            assert limited.headers.get("retry-after")
            assert limited.json() == {"detail": "Too many requests"}
            llm_key_rate_limit._windows.clear()

            submit_ip = {"X-Real-IP": "198.51.100.5"}
            for _ in range(10):
                assert (await client.put(
                    "/api/admin/llm-config", headers=submit_ip, json={"model": "review"}
                )).status_code == 200
            limited_submit = await client.put(
                "/api/admin/llm-config", headers=submit_ip, json={"model": secret}
            )
            assert limited_submit.status_code == 429
            assert limited_submit.headers.get("retry-after")
            assert secret not in limited_submit.text
            llm_key_rate_limit._windows.clear()

            app.dependency_overrides.pop(get_current_user)
            assert (await client.get("/api/admin/llm-config/public-key")).status_code == 401
            assert (await client.put("/api/admin/llm-config", json={})).status_code == 401
        await engine.dispose()
        get_settings.cache_clear()

    asyncio.run(run())
