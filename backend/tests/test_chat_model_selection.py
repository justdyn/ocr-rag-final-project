"""Chat stream uses the administrator default, including for older clients."""
from __future__ import annotations

import asyncio
import base64
import os
import sys
from pathlib import Path
from unittest.mock import AsyncMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


import httpx
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

import app.models  # noqa: F401
from app.core.config import get_settings
from app.core.database import Base, get_db
from app.dependencies.auth import get_current_user
from app.tensho import create_app
from app.models.conversation import Conversation
from app.models.user import User
from app.models.llm_config import LlmConfig


class FakeProvider:
    def __init__(self, *, model: str | None = None, settings: object | None = None) -> None:
        self.model = model or "default-from-settings"

    def require_configured(self) -> None:
        return None

    async def stream_chat(self, *, messages: list[dict[str, str]]):
        yield "Test reply"

    async def complete_chat(self, *, messages: list[dict[str, str]]) -> str:
        return '{"title": "Generated test title"}'


async def check_stream() -> None:
    engine = create_async_engine("sqlite+aiosqlite://")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    Session = async_sessionmaker(engine, expire_on_commit=False)

    async with Session() as db:
        os.environ["LLM_KEK"] = base64.b64encode(b"c" * 32).decode()
        os.environ["LLM_KEK_ID"] = "test-kek-v1"
        get_settings.cache_clear()
        from app.services.llm_key_crypto import encrypt_stored_key

        encrypted_key = encrypt_stored_key("test-key", row_id="default")
        db.add(
            Conversation(
                id="c1",
                user_id="u1",
                knowledge_id=None,
                title="Thread",
                title_source="auto",
                llm_model="stored/model",
                created_at=1,
                updated_at=1,
            )
        )
        db.add(
            LlmConfig(
                id="default", **encrypted_key, llm_model="admin/default", updated_at=1
            )
        )
        await db.commit()

    app = create_app()

    async def override_get_db():
        async with Session() as session:
            yield session

    async def override_user():
        return User(
            id="u1",
            name="Test",
            email="u1@test.local",
            role="user",
            created_at=1,
            updated_at=1,
        )

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = override_user

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.patch("/api/conversations/c1", json={"llm_model": "other"})
        assert response.status_code == 400

        fake_retrieval = type("Retrieval", (), {"results": []})()
        with (
            patch("app.services.chat.run_query", new=AsyncMock(return_value=fake_retrieval)),
            patch("app.services.chat.get_llm_provider", side_effect=FakeProvider) as provider,
            patch("app.services.chat.AsyncSessionLocal", Session),
            patch("app.services.title.AsyncSessionLocal", Session),
        ):
            response = await client.post(
                "/api/chat/completions",
                json={
                    "scope_type": "knowledge",
                    "scope_id": "k1",
                    "query": "What is SPJ?",
                    "conversation_id": "c1",
                    "model": "some-other-model",
                },
            )
        assert response.status_code == 200, response.text
        assert "Test reply" in response.text
        assert "Generated test title" in response.text
        assert "event: done" in response.text
        assert provider.call_args.kwargs["model"] == "admin/default"

        response = await client.put("/api/admin/llm-config", json={"model": "other"})
        assert response.status_code == 403

    await engine.dispose()


def test_stream_uses_admin_default(monkeypatch) -> None:
    monkeypatch.setenv("LLM_MODEL", "environment/default")
    get_settings.cache_clear()
    try:
        asyncio.run(check_stream())
    finally:
        get_settings.cache_clear()


if __name__ == "__main__":
    import pytest

    with pytest.MonkeyPatch.context() as monkeypatch:
        test_stream_uses_admin_default(monkeypatch)
    print("test_chat_model_selection: ok")
