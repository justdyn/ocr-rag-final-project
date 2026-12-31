"""Retry / edit: `edit_from_message_id` cuts the thread at a user turn before re-asking."""
from __future__ import annotations

import asyncio
from types import SimpleNamespace

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

import app.models  # noqa: F401 (registers all tables on Base.metadata)
import app.services.chat as chat_mod
from app.core.database import Base, get_db
from app.dependencies.auth import get_current_user
from app.models.conversation import Conversation
from app.models.message import Message
from app.models.spj_draft import SpjDraft
from app.models.spj_output import SpjOutput
from app.models.user import User
from app.models.user_memory import UserMemory
from app.services.chat import ChatServiceError, prepare_chat, stream_chat_events
from app.tensho import create_app


class _Provider:
    async def stream_chat(self, messages):
        yield "Fresh answer."

    async def complete_chat(self, messages):
        return "Fresh answer."


def _patch_llm(monkeypatch) -> list[list[dict[str, str]]]:
    """Stub retrieval, LLM config and title so only the history path is real."""
    prompts: list[list[dict[str, str]]] = []

    async def fake_query(db, **kwargs):
        return SimpleNamespace(results=[])

    async def fake_settings(db):
        return SimpleNamespace(api_key="test-key", model="test-model")

    async def fake_title(**kwargs):
        return None

    real_build = chat_mod.build_rag_messages

    def capture_build(**kwargs):
        bundle = real_build(**kwargs)
        prompts.append(list(kwargs["history"]))
        return bundle

    monkeypatch.setattr(chat_mod, "run_query", fake_query)
    monkeypatch.setattr(chat_mod, "resolve_llm_settings", fake_settings)
    monkeypatch.setattr(chat_mod, "get_llm_provider", lambda **kwargs: _Provider())
    monkeypatch.setattr(chat_mod, "generate_title_for_chat", fake_title)
    monkeypatch.setattr(chat_mod, "build_rag_messages", capture_build)
    return prompts


def _thread(conversation_id: str = "c1", user_id: str = "u1", tag: str = "") -> list:
    return [
        Conversation(id=conversation_id, user_id=user_id, knowledge_id="kb", title="Chat",
                     title_source="auto", title_generated_at=1, created_at=1, updated_at=1),
        Message(id=f"q1{tag}", conversation_id=conversation_id, role="user", content="first question", created_at=1),
        Message(id=f"a1{tag}", conversation_id=conversation_id, role="assistant", content="first answer", created_at=2),
        Message(id=f"q2{tag}", conversation_id=conversation_id, role="user", content="second question", created_at=3),
        Message(id=f"a2{tag}", conversation_id=conversation_id, role="assistant", content="second answer", created_at=4),
        UserMemory(id=f"mem{tag}", user_id=user_id, content="likes tea", category="other", importance=0.5,
                   source_conversation_id=conversation_id, source_message_id=f"a2{tag}",
                   status="active", created_at=1, updated_at=1),
    ]


async def _setup():
    engine = create_async_engine("sqlite+aiosqlite://")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    return engine, async_sessionmaker(engine, expire_on_commit=False)


async def _contents(Session, conversation_id: str = "c1") -> list[tuple[str, str]]:
    async with Session() as db:
        rows = await db.scalars(
            select(Message).where(Message.conversation_id == conversation_id).order_by(Message.created_at)
        )
        return [(row.role, row.content) for row in rows]


def test_edit_replaces_the_turn_and_everything_after_it(monkeypatch) -> None:
    prompts = _patch_llm(monkeypatch)

    async def run() -> None:
        engine, Session = await _setup()
        async with Session() as db:
            db.add_all(_thread())
            await db.commit()

        async with Session() as db:
            prepared, provider = await prepare_chat(
                db, user_id="u1", scope_type="knowledge", scope_id="kb",
                query="second question, rephrased", conversation_id="c1", edit_from_message_id="q2",
            )
        # The rebuilt prompt no longer sees the replaced exchange.
        assert prompts[-1] == [
            {"role": "user", "content": "first question"},
            {"role": "assistant", "content": "first answer"},
        ]
        assert await _contents(Session) == [
            ("user", "first question"),
            ("assistant", "first answer"),
            ("user", "second question, rephrased"),
        ]

        monkeypatch.setattr(chat_mod, "AsyncSessionLocal", Session)
        frames = [frame async for frame in stream_chat_events(prepared=prepared, provider=provider)]
        assert f'"user_message_id": "{prepared.user_message_id}"' in frames[0]
        assert (await _contents(Session))[-1] == ("assistant", "Fresh answer.")
        async with Session() as db:
            assert (await db.get(UserMemory, "mem")).source_message_id is None
        await engine.dispose()

    asyncio.run(run())


def test_refused_cuts_leave_the_thread_untouched(monkeypatch) -> None:
    _patch_llm(monkeypatch)

    async def run() -> None:
        engine, Session = await _setup()
        async with Session() as db:
            db.add_all([
                *_thread(),
                *_thread("c2", "u2", tag="-other"),
            ])
            await db.commit()
        before = await _contents(Session)

        cases = [
            ({"edit_from_message_id": "a1"}, 400),  # assistant turn
            ({"edit_from_message_id": "q1-other"}, 404),  # someone else's thread
            ({"edit_from_message_id": "missing"}, 404),
        ]
        for extra, status in cases:
            async with Session() as db:
                try:
                    await prepare_chat(db, user_id="u1", scope_type="knowledge", scope_id="kb",
                                       query="again", conversation_id="c1", **extra)
                except ChatServiceError as exc:
                    assert exc.status_code == status, (extra, exc.message)
                else:
                    raise AssertionError(f"expected {status} for {extra}")

        async with Session() as db:
            try:
                await prepare_chat(db, user_id="u1", scope_type="knowledge", scope_id="kb",
                                   query="again", edit_from_message_id="q1")
            except ChatServiceError as exc:
                assert exc.status_code == 400
            else:
                raise AssertionError("edit without a conversation must be refused")

        assert await _contents(Session) == before
        await engine.dispose()

    asyncio.run(run())


def test_api_refuses_to_cut_through_an_spj_package(monkeypatch) -> None:
    _patch_llm(monkeypatch)

    async def run() -> None:
        engine, Session = await _setup()
        async with Session() as db:
            db.add_all([
                *_thread(),
                SpjDraft(id="d1", user_id="u1", knowledge_id="kb", conversation_id="c1",
                         fields={}, confirmed=True, created_at=1, updated_at=1),
                SpjOutput(id="o1", draft_id="d1", conversation_id="c1", message_id="a2", owner_id="u1",
                          version=1, created_at=1,
                          **{f"{kind}_{field}": value for kind in ("xlsx", "docx", "pdf") for field, value in (
                              ("path", f"spj_outputs/d1/v1/out.{kind}"), ("size", 1), ("sha256", "0" * 64))}),
            ])
            await db.commit()

        app = create_app()

        async def override_get_db():
            async with Session() as session:
                yield session

        async def override_user():
            return User(id="u1", name="T", email="u1@t.local", role="user", created_at=1, updated_at=1)

        app.dependency_overrides[get_db] = override_get_db
        app.dependency_overrides[get_current_user] = override_user
        body = {"scope_type": "knowledge", "scope_id": "kb", "query": "again",
                "conversation_id": "c1", "stream": False}

        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            res = await client.post("/api/chat/completions", json={**body, "edit_from_message_id": "q2"})
            assert res.status_code == 409, res.text
            assert len(await _contents(Session)) == 4

            # Plain sends still append after the package.
            res = await client.post("/api/chat/completions", json=body)
            assert res.status_code == 200, res.text
            assert len(await _contents(Session)) == 6
        await engine.dispose()

    asyncio.run(run())
