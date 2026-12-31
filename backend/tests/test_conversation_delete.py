"""Owner-scoped chat delete: DELETE /api/conversations/{id} contract."""
from __future__ import annotations

import asyncio
from types import SimpleNamespace

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

import app.models  # noqa: F401 — registers all tables on Base.metadata
from app.core.database import Base, get_db
from app.dependencies.auth import get_current_user
from app.models.conversation import Conversation
from app.models.file import File
from app.models.knowledge import Knowledge, KnowledgeFile
from app.models.message import Message
from app.models.spj_draft import SpjDraft
from app.models.spj_output import SpjOutput
from app.models.user import User
from app.models.user_memory import UserMemory
from app.services import spj_outputs
from app.tensho import create_app


def _seed(conversation_id: str, user_id: str, suffix: str) -> list:
    out_dir = f"spj_outputs/d{suffix}/v1"
    return [
        Conversation(id=conversation_id, user_id=user_id, knowledge_id="kb", title="Chat",
                     title_source="auto", created_at=1, updated_at=1),
        Message(id=f"m{suffix}", conversation_id=conversation_id, role="user", content="hi", created_at=1),
        Message(id=f"a{suffix}", conversation_id=conversation_id, role="assistant", content="ok", created_at=2),
        SpjDraft(id=f"d{suffix}", user_id=user_id, knowledge_id="kb", conversation_id=conversation_id,
                 fields={}, confirmed=True, created_at=1, updated_at=1),
        SpjOutput(id=f"o{suffix}", draft_id=f"d{suffix}", conversation_id=conversation_id,
                  message_id=f"a{suffix}", owner_id=user_id, version=1, created_at=1,
                  **{f"{kind}_{field}": value for kind in ("xlsx", "docx", "pdf") for field, value in (
                      ("path", f"{out_dir}/out.{kind}"), ("size", 1), ("sha256", "0" * 64))}),
        UserMemory(id=f"mem{suffix}", user_id=user_id, content="likes tea", category="other", importance=0.5,
                   source_conversation_id=conversation_id, source_message_id=f"m{suffix}",
                   status="active", created_at=1, updated_at=1),
    ]


def test_delete_removes_children_and_keeps_library(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(spj_outputs, "get_settings", lambda: SimpleNamespace(data_dir=tmp_path))
    out_dir = tmp_path / "spj_outputs" / "d1" / "v1"
    out_dir.mkdir(parents=True)
    for kind in ("xlsx", "docx", "pdf"):
        (out_dir / f"out.{kind}").write_bytes(b"x")
    outside = tmp_path / "keep.txt"
    outside.write_text("stay")

    async def run() -> None:
        engine = create_async_engine("sqlite+aiosqlite://")
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        Session = async_sessionmaker(engine, expire_on_commit=False)
        async with Session() as db:
            db.add_all([
                Knowledge(id="kb", user_id="u1", name="Scope", created_at=1, updated_at=1),
                File(id="f1", user_id="u1", filename="receipt.pdf", status="ready", created_at=1, updated_at=1),
                KnowledgeFile(id="kf1", knowledge_id="kb", file_id="f1", created_at=1),
                *_seed("c1", "u1", "1"),
                *_seed("c2", "u1", "2"),
            ])
            await db.commit()

        current = {"id": "u2"}
        app = create_app()

        async def override_get_db():
            async with Session() as session:
                yield session

        async def override_user():
            return User(id=current["id"], name="T", email=f"{current['id']}@t.local",
                        role="user", created_at=1, updated_at=1)

        app.dependency_overrides[get_db] = override_get_db
        app.dependency_overrides[get_current_user] = override_user

        async def count(model, column, value) -> int:
            async with Session() as db:
                return await db.scalar(select(func.count()).select_from(model).where(column == value))

        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            assert (await client.delete("/api/conversations/c1")).status_code == 404
            assert await count(Conversation, Conversation.id, "c1") == 1
            assert await count(Message, Message.conversation_id, "c1") == 2
            assert await count(SpjOutput, SpjOutput.conversation_id, "c1") == 1
            assert out_dir.exists()

            current["id"] = "u1"
            res = await client.delete("/api/conversations/c1")
            assert res.status_code == 204, res.text
            assert (await client.delete("/api/conversations/c1")).status_code == 404

        assert await count(Conversation, Conversation.id, "c1") == 0
        assert await count(Message, Message.conversation_id, "c1") == 0
        assert await count(SpjDraft, SpjDraft.conversation_id, "c1") == 0
        assert await count(SpjOutput, SpjOutput.conversation_id, "c1") == 0
        assert not out_dir.exists()
        assert outside.read_text() == "stay"
        async with Session() as db:
            mem = await db.get(UserMemory, "mem1")
            assert mem is not None
            assert mem.source_conversation_id is None and mem.source_message_id is None
            assert await db.get(File, "f1") is not None
            assert await db.get(Knowledge, "kb") is not None
            assert await db.get(KnowledgeFile, "kf1") is not None
            # sibling chat untouched
            assert await db.get(Conversation, "c2") is not None
            assert await db.get(SpjDraft, "d2") is not None
            assert (await db.get(UserMemory, "mem2")).source_conversation_id == "c2"
        await engine.dispose()

    asyncio.run(run())


def test_remove_dir_refuses_paths_outside_outputs_root(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(spj_outputs, "get_settings", lambda: SimpleNamespace(data_dir=tmp_path / "data"))
    victim = tmp_path / "victim" / "v1"
    victim.mkdir(parents=True)
    spj_outputs.remove_output_dirs([("../../victim", 1)])
    assert victim.exists()
