import asyncio
import hashlib
from io import BytesIO
from types import SimpleNamespace

import pytest
from fastapi import UploadFile
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

import app.models  # noqa: F401
from app.core.database import Base
from app.models.file import File
from app.models.knowledge import Knowledge, KnowledgeFile
from app.services import chat, chat_attachment_wait, files, ingestion


@pytest.mark.parametrize("fails", [False, True])
def test_ingestion_clears_progress(monkeypatch, fails):
    from contextlib import asynccontextmanager

    @asynccontextmanager
    async def session():
        yield object()

    async def ingest(db, file_id):
        assert ingestion.get_progress(file_id) == 0.0
        if fails:
            raise RuntimeError("ingestion failed")

    async def run():
        monkeypatch.setattr(ingestion, "AsyncSessionLocal", session)
        monkeypatch.setattr(ingestion, "run_ingestion", ingest)
        if fails:
            with pytest.raises(RuntimeError, match="ingestion failed"):
                await ingestion.process_file_by_id("test-file")
        else:
            await ingestion.process_file_by_id("test-file")
        assert ingestion.get_progress("test-file") is None

    asyncio.run(run())


@pytest.mark.parametrize(("payload", "status"), [
    (b"%PDF-" + b"x" * 16, 413), (b"bad", 400), (b"", 400), (b"%PDF-ok", None),
])
def test_streaming_upload(tmp_path, monkeypatch, payload, status):
    async def run():
        dest = tmp_path / "upload.pdf"
        upload = UploadFile(BytesIO(payload), filename=dest.name)
        monkeypatch.setattr(files, "_UPLOAD_CHUNK", 8)
        if status is None:
            assert await files._stream_upload_to_disk(upload, dest, extension=".pdf", max_bytes=16) == (
                len(payload), hashlib.sha256(payload).hexdigest(),
            )
            assert dest.read_bytes() == payload
        else:
            with pytest.raises(files.FileServiceError) as error:
                await files._stream_upload_to_disk(upload, dest, extension=".pdf", max_bytes=16)
            assert error.value.status_code == status
            assert not dest.exists()
        assert not dest.with_suffix(".pdf.part").exists()

    asyncio.run(run())


@pytest.mark.parametrize("outcome", ["ready", "failed", "timeout", "outside"])
def test_wait_only_for_owned_scope_members(monkeypatch, outcome):
    async def run():
        engine = create_async_engine("sqlite+aiosqlite://")
        try:
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            sessions = async_sessionmaker(engine)
            monkeypatch.setattr(chat, "AsyncSessionLocal", sessions)
            monkeypatch.setattr(chat_attachment_wait, "get_settings", lambda: SimpleNamespace(
                attachment_wait_timeout_s=0.1 if outcome == "timeout" else 2,
            ))
            async with sessions() as db:
                db.add(Knowledge(id="scope", user_id="owner", name="Scope", created_at=1, updated_at=1))
                db.add(File(id="file", user_id="owner", filename="receipt.pdf",
                            status="failed" if outcome == "failed" else "processing", created_at=1, updated_at=1))
                if outcome != "outside":
                    db.add(KnowledgeFile(id="member", knowledge_id="scope", file_id="file", created_at=1))
                await db.commit()
            events = chat_attachment_wait.wait_for_chat_attachments("owner", "knowledge", "scope", None, ["file"])
            first = await anext(events)
            if outcome in {"ready", "timeout"}:
                assert '"state": "waiting"' in first
                if outcome == "ready":
                    async with sessions() as db:
                        await db.execute(update(File).values(status="ready"))
                        await db.commit()
                first = await anext(events)
            assert f'"state": "{ "failed" if outcome == "outside" else outcome }"' in first
            if outcome == "outside":
                assert '"waiting": []' in first
            with pytest.raises(StopAsyncIteration if outcome == "ready" else chat.ChatServiceError):
                await anext(events)
        finally:
            await engine.dispose()

    asyncio.run(run())
