import asyncio
import json
from contextlib import aclosing
from io import BytesIO
from unittest.mock import AsyncMock
from zipfile import ZipFile

import app.models  # noqa: F401
import httpx
import pytest
from PIL import Image
from pypdf import PdfWriter
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.config import get_settings
from app.core.database import Base, get_db
from app.dependencies.auth import get_current_user
from app.models.document_chunk import DocumentChunk
from app.models.file import File
from app.models.user import User
from app.services import extraction, ingestion
from app.services.chat import ChatPrepared, stream_chat_events
from app.services.chunking import split_text_with_offsets
from app.services.llm.prompt import build_source_blocks
from app.services.ocr.tesseract import OcrPageResult
from app.services.retrieval import query
from app.services.retrieval.bm25_cache import clear_all_bm25_cache
from app.tensho import create_app


def test_repeated_chunk_text_keeps_distinct_start_offsets():
    assert split_text_with_offsets("a" * 1900) == [(0, "a" * 1000), (900, "a" * 1000)]


@pytest.mark.parametrize(
    ("filename", "method"), [("nota fixture.png", "ocr:tesseract"), ("fixture.xlsx", "text_layer")],
)
def test_upload_stays_ready_without_page_for_unpaginated_sources(tmp_path, monkeypatch, filename, method):
    monkeypatch.setenv("UPLOAD_DIR", str(tmp_path))
    monkeypatch.setattr("app.services.files.get_settings", get_settings.__wrapped__)
    monkeypatch.setattr(extraction, "ocr_image_path", lambda _: OcrPageResult("Receipt OCR text", 90))
    monkeypatch.setattr(ingestion, "delete_file_collection", lambda _: None)
    monkeypatch.setattr(ingestion, "embed_texts", lambda texts: [[1.0]] * len(texts))
    indexed = {}
    monkeypatch.setattr(ingestion, "upsert_chunks", lambda **values: indexed.update(values) or "file-upload")
    blob = BytesIO()
    if filename.endswith(".png"):
        Image.new("RGB", (20, 20), "white").save(blob, format="PNG")
    else:
        with ZipFile(blob, "w") as workbook:
            workbook.writestr(
                "xl/worksheets/sheet1.xml",
                '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                '<sheetData><row><c><v>1000</v></c></row></sheetData></worksheet>',
            )

    async def check():
        engine = create_async_engine("sqlite+aiosqlite://")
        try:
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            session = async_sessionmaker(engine, expire_on_commit=False)
            monkeypatch.setattr(ingestion, "AsyncSessionLocal", session)

            async def request_session():
                async with session() as db:
                    yield db

            app = create_app()
            app.dependency_overrides[get_db] = request_session
            app.dependency_overrides[get_current_user] = lambda: User(id="owner")
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test",
            ) as client:
                upload = await client.post("/api/files", files={"file": (filename, blob.getvalue())})
                assert upload.status_code == 201, upload.text
                file_id = upload.json()["id"]
                status = await client.get(f"/api/files/{file_id}/status")
                assert status.json() == {
                    "id": file_id, "status": "ready", "extraction_method": method, "error": None,
                    "progress": None,
                }
            async with session() as db:
                chunk = (await db.scalars(select(DocumentChunk))).one()
                assert (chunk.page, chunk.extraction_method) == (None, method)
            assert "page" not in indexed["metadatas"][0]
        finally:
            await engine.dispose()

    asyncio.run(check())


@pytest.mark.parametrize("scanned_middle", [False, True])
def test_pdf_pages_survive_ingestion_and_hybrid_citations(tmp_path, monkeypatch, scanned_middle):
    path = tmp_path / "pages.pdf"
    writer = PdfWriter()
    for _ in range(3):
        writer.add_blank_page(width=72, height=72)
    writer.write(path)
    texts = iter(["alpha " * 170, "" if scanned_middle else "target " * 150, "gamma " * 170])
    monkeypatch.setattr(
        "pypdf._page.PageObject.extract_text", lambda self: next(texts)
    )
    indexed = {}
    ocr_pages = []

    def ocr(image):
        ocr_pages.append(image.size)
        return OcrPageResult("target " * 150, 90)

    monkeypatch.setattr("app.services.ocr.require_tesseract", lambda: None)
    monkeypatch.setattr(extraction, "ocr_image", ocr)
    monkeypatch.setattr(ingestion, "delete_file_collection", lambda _: None)
    monkeypatch.setattr(ingestion, "upsert_chunks", lambda **values: indexed.update(values) or "file-pdf")
    monkeypatch.setattr(ingestion, "embed_texts", lambda texts: [[1.0]] * len(texts))
    monkeypatch.setattr(query, "embed_texts", lambda texts: [[1.0]] * len(texts))
    monkeypatch.setattr(query, "query_file_collections", lambda **_: [])

    async def check():
        engine = create_async_engine("sqlite+aiosqlite://")
        try:
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            session = async_sessionmaker(engine, expire_on_commit=False)
            async with session() as db:
                db.add(File(id="pdf", user_id="owner", filename=path.name,
                            path=str(path), status="pending", created_at=1, updated_at=1))
                await db.commit()
                await ingestion.run_ingestion(db, "pdf")
                chunks = (await db.scalars(select(DocumentChunk).order_by(DocumentChunk.chunk_index))).all()
                assert list(dict.fromkeys(chunk.page for chunk in chunks)) == [1, 2, 3]
                assert len(ocr_pages) == int(scanned_middle)
                file = await db.get(File, "pdf")
                assert file.extraction_method == ("mixed" if scanned_middle else "text_layer")
                assert {chunk.extraction_method for chunk in chunks if chunk.page == 2} == {
                    "ocr:tesseract" if scanned_middle else "text_layer"
                }
                assert {chunk.extraction_method for chunk in chunks if chunk.page != 2} == {"text_layer"}
                assert [chunk.page for chunk in chunks] == [meta["page"] for meta in indexed["metadatas"]]
                assert [chunk.extraction_method for chunk in chunks] == [
                    meta["extraction_method"] for meta in indexed["metadatas"]
                ]
                result = await query.run_query(
                    db, user_id="owner", scope_type="file", scope_id="pdf", query="target", k=1,
                )
                _, citations = build_source_blocks(result.results)
                prepared = ChatPrepared(
                    conversation_id="thread", user_message_id="message", messages=[],
                    sources=citations, query="target", user_id="owner",
                )
                # This frame precedes provider calls and session creation.
                async with aclosing(stream_chat_events(prepared=prepared, provider=AsyncMock())) as frames:
                    frame = await anext(frames)
                event, payload, *_ = frame.splitlines()
                assert event == "event: sources"
                assert json.loads(payload.removeprefix("data: "))["sources"][0]["page"] == 2
        finally:
            clear_all_bm25_cache()
            await engine.dispose()

    asyncio.run(check())
