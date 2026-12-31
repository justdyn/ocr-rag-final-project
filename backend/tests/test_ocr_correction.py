import asyncio
import base64
import json
import logging
from io import BytesIO
from random import Random
from types import SimpleNamespace

import httpx
import pytest
from PIL import Image, ImageDraw
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.config import get_settings
from app.core.database import Base, get_db
from app.dependencies.auth import get_current_user
from app.models import Conversation, DocumentChunk, File, Knowledge, KnowledgeFile, LlmConfig, User
from app.schemas.query import QueryChunkResult
from app.services import extraction, ingestion
from app.services.llm import get_llm_provider
from app.services.llm.base import LLMProviderError
from app.services.llm_config import ResolvedLLMSettings
from app.services.ocr import OcrPageResult
from app.services.ocr_correction import correct_ocr_pages
from app.tensho import create_app


@pytest.fixture(autouse=True)
def enable_audit_capture(monkeypatch, caplog):
    # Alembic fileConfig in migration tests can disable existing loggers.
    logger = logging.getLogger("app.ocr_egress")
    monkeypatch.setattr(logger, "disabled", False)
    logger.addHandler(caplog.handler)
    try:
        yield
    finally:
        logger.removeHandler(caplog.handler)


@pytest.fixture
def mock_llm(monkeypatch):
    client = httpx.AsyncClient

    def setup(handler):
        monkeypatch.setattr(
            "app.services.llm.openai_compatible.httpx.AsyncClient",
            lambda **kwargs: client(transport=httpx.MockTransport(handler), **kwargs),
        )
        return get_llm_provider(settings=ResolvedLLMSettings(
            api_key="test", base_url="https://llm.example.test", model="test",
            timeout_seconds=2, source="env",
        ))
    return setup


@pytest.mark.parametrize("scenario", ["off", "filter", "changed-digit", "lost-marker", "accepted"])
def test_ocr_correction_payload_rejection_and_audit(monkeypatch, mock_llm, caplog, scenario):
    random = Random(42)
    values = ["".join(str(random.randrange(10)) for _ in range(n)) for n in (10, 18, 12, 15)]
    name = "Nama Kanari Sintetis"
    original = "\n".join(f"{label}: {value}" for label, value in zip(("NIM", "NIP", "Rekening", "NPWP"), values))
    original += f"\n{name}\nTtoal Rp 150.000"
    if scenario == "filter":
        original += "\n[[PII_99]]"
    calls = []

    def respond(request):
        masked = json.loads(request.content)["messages"][-1]["content"]
        calls.append(masked)
        expected = masked.replace("Ttoal", "Total")
        if scenario == "changed-digit":
            expected = expected.replace("150.000", "160.000")
        if scenario == "lost-marker":
            expected = expected.replace("[[PII_1]]", "")
        return httpx.Response(200, json={"choices": [{"message": {"content": expected}}]})

    provider = mock_llm(respond)
    monkeypatch.setattr("app.services.llm_config.get_settings", lambda: get_settings().model_copy(
        update={"llm_api_key": provider.api_key, "llm_base_url": provider.base_url},
    ))

    async def run():
        engine = create_async_engine("sqlite+aiosqlite:///:memory:")
        try:
            async with engine.begin() as connection:
                await connection.run_sync(Base.metadata.create_all)
            async with async_sessionmaker(engine, expire_on_commit=False)() as db:
                db.add(LlmConfig(id="default", updated_at=0, text_correction_enabled=scenario != "off"))
                await db.commit()
                return await correct_ocr_pages(db, file_id="file", user_id="owner",
                                               pages={"1": original}, confidence={"1": 41})
        finally:
            await engine.dispose()

    result = asyncio.run(run())
    assert len(calls) == (0 if scenario in {"off", "filter"} else 1)
    if calls:
        assert all(value not in calls[0] for value in values)
        assert name in calls[0]  # Known limitation: pattern masking does not detect names.
        assert "file_id=file user_id=owner page=1 kind=text" in caplog.text
    assert name not in caplog.text
    assert all(value not in caplog.text for value in values)
    assert result == ({"1": original.replace("Ttoal", "Total")} if scenario == "accepted" else {})


@pytest.mark.parametrize("stream", [False, True], ids=["json", "sse"])
def test_upload_ocr_and_chat_send_only_text(tmp_path, monkeypatch, mock_llm, stream):
    monkeypatch.setenv("RECEIPT_VISION_ENABLED", "1")
    settings = get_settings.__wrapped__().model_copy(update={
        "upload_dir": tmp_path, "llm_api_key": "test",
        "llm_base_url": "https://llm.example.test", "user_memory_enabled": False,
    })
    monkeypatch.setattr("app.services.chat.get_settings", lambda: settings)
    monkeypatch.setattr("app.services.files.get_settings", lambda: settings)
    monkeypatch.setattr("app.services.llm_config.get_settings", lambda: settings)
    raw_text = "Nota sintetis Ttoal 150000"
    image = Image.new("RGB", (320, 80), "white")
    ImageDraw.Draw(image).text((8, 8), raw_text, fill="black")
    blob = BytesIO()
    image.save(blob, format="PNG")
    png = blob.getvalue()
    calls = []

    def local_ocr(path):
        with Image.open(path) as received:
            assert received.tobytes() == image.tobytes()
        return OcrPageResult(raw_text, 40)

    def respond(request):
        payload = json.loads(request.content)
        calls.append((request.content, payload))
        if payload["stream"]:
            return httpx.Response(200, text='data: {"choices":[{"delta":{"content":"Reply"}}]}\n\ndata: [DONE]\n\n')
        content = payload["messages"][-1]["content"]
        reply = content.replace("Ttoal", "Total") if len(calls) == 1 else "Reply"
        return httpx.Response(200, json={"choices": [{"message": {"content": reply}}]})

    monkeypatch.setattr(extraction, "ocr_image_path", local_ocr)
    monkeypatch.setattr(ingestion, "delete_file_collection", lambda _: None)
    monkeypatch.setattr(ingestion, "embed_texts", lambda texts: [[1.0]] * len(texts))
    monkeypatch.setattr(ingestion, "upsert_chunks", lambda **_: "file-test")

    async def run():
        app_client = httpx.AsyncClient
        engine = create_async_engine("sqlite+aiosqlite://")
        factory = async_sessionmaker(engine, expire_on_commit=False)
        try:
            async with engine.begin() as connection:
                await connection.run_sync(Base.metadata.create_all)
            async with factory() as db:
                owner = User(id="owner", name="Test", email="owner@example.test", created_at=1, updated_at=1)
                db.add_all([
                    owner, LlmConfig(id="default", updated_at=1, text_correction_enabled=True),
                    Knowledge(id="kb", user_id="owner", name="Test", created_at=1, updated_at=1),
                    Conversation(id="thread", user_id="owner", knowledge_id="kb", title="Test",
                                 title_source="manual", created_at=1, updated_at=1),
                ])
                await db.commit()

            async def request_db():
                async with factory() as db:
                    yield db

            async def retrieve(db, **_):
                chunk = (await db.scalars(select(DocumentChunk))).one()
                return SimpleNamespace(results=[QueryChunkResult(
                    chunk_id=chunk.id, file_id=chunk.file_id, text=chunk.text,
                    rank=1, rerank_score=1, extraction_method=chunk.extraction_method,
                )])

            monkeypatch.setattr(ingestion, "AsyncSessionLocal", factory)
            monkeypatch.setattr("app.services.chat.AsyncSessionLocal", factory)
            monkeypatch.setattr("app.services.title.AsyncSessionLocal", factory)
            monkeypatch.setattr("app.services.chat.run_query", retrieve)
            app = create_app()
            app.dependency_overrides[get_db] = request_db
            app.dependency_overrides[get_current_user] = lambda: owner
            mock_llm(respond)
            async with app_client(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
                upload = await client.post("/api/files", files={"file": ("nota.png", png, "image/png")})
                assert upload.status_code == 201, upload.text
                file_id = upload.json()["id"]
                status = await client.get(f"/api/files/{file_id}/status")
                assert status.json()["status"] == "ready", status.text
                assert (await client.post(f"/api/files/{file_id}/vision-consent", json={"consent": True})).status_code == 404
                async with factory() as db:
                    file = await db.get(File, file_id)
                    assert file.meta["ocr_page_confidence"] == {"1": 40}
                    assert file.data["text"] == raw_text
                    assert file.data["retrieval_text"] == raw_text.replace("Ttoal", "Total")
                    chunk = (await db.scalars(select(DocumentChunk))).one()
                    assert "Total" in chunk.text and "Ttoal" not in chunk.text
                    db.add(KnowledgeFile(id="membership", knowledge_id="kb", file_id=file_id, created_at=1))
                    await db.commit()
                answer = await client.post("/api/chat/completions", json={
                    "scope_type": "knowledge", "scope_id": "kb", "conversation_id": "thread",
                    "query": "Read receipt", "stream": stream,
                })
                assert answer.status_code == 200, answer.text
                assert "Reply" in answer.text
                if stream:
                    assert "event: done" in answer.text
        finally:
            await engine.dispose()

    asyncio.run(run())
    assert len(calls) == 2
    for body, payload in calls:
        assert all(isinstance(message["content"], str) for message in payload["messages"])
        for forbidden in (b"image_url", b"data:image", png, base64.b64encode(png), png.hex().encode()):
            assert forbidden not in body
    assert "Correct OCR spelling only" in calls[0][1]["messages"][0]["content"]
    assert raw_text.replace("Ttoal", "Total") in str(calls[1][1]["messages"])  # chat retrieves corrected chunks


@pytest.mark.parametrize("content", [None, b"binary", [{"type": "text", "text": "text"}]])
@pytest.mark.parametrize("stream", [False, True])
def test_llm_rejects_non_string_before_http(mock_llm, content, stream):
    def unexpected_request(_):
        pytest.fail("Invalid content reached the HTTP boundary")

    provider = mock_llm(unexpected_request)
    messages = [{"role": "user", "content": content}]

    async def run():
        with pytest.raises(LLMProviderError, match="require text content"):
            if stream:
                async for _ in provider.stream_chat(messages=messages):
                    pytest.fail("Invalid content produced a token")
            else:
                await provider.complete_chat(messages=messages)

    asyncio.run(run())
