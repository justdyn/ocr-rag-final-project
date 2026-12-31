"""End-to-end file ingestion: extract → chunk → embed → Chroma + DB rows."""

from __future__ import annotations

import asyncio
import time
import uuid
from bisect import bisect_right
from pathlib import Path
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import AsyncSessionLocal
from app.core.sqlite import run_with_lock_retry
from app.models.document_chunk import DocumentChunk
from app.models.file import File
from app.models.knowledge import KnowledgeFile
from app.services.chunking import split_text_with_offsets
from app.services.chroma_store import delete_file_collection, upsert_chunks
from app.services.embeddings import embed_texts
from app.services.extraction import ExtractionError, extract_file
from app.services.ocr_correction import correct_ocr_pages, retrieval_text, split_pages
from app.services.knowledge import invalidate_caches_for_file
from app.services.spj_fields import extract_fields as extract_spj_fields


# --- Progress + concurrency -------------------------------------------------
# Stage progress lives in-process (single uvicorn worker); the status endpoint
# reads it so the UI ring can advance during OCR/embedding instead of spinning.
_PROGRESS: dict[str, float] = {}
# OCR + embedding are CPU-bound. Cap parallel ingestions so 5 uploads at once
# do not thrash the CPU; the rest wait as "pending".
_INGEST_SLOTS = asyncio.Semaphore(get_settings().ingest_concurrency)


def get_progress(file_id: str) -> float | None:
    return _PROGRESS.get(file_id)


def clear_progress(file_id: str) -> None:
    _PROGRESS.pop(file_id, None)


def _set_progress(file_id: str, value: float) -> None:
    if file_id in _PROGRESS:
        _PROGRESS[file_id] = max(_PROGRESS[file_id], min(1.0, value))


async def process_file_by_id(file_id: str) -> None:
    """Background entrypoint — opens its own DB session (request session is closed)."""
    _PROGRESS[file_id] = 0.0
    try:
        async with _INGEST_SLOTS:
            async with AsyncSessionLocal() as db:
                await run_ingestion(db, file_id)
    finally:
        clear_progress(file_id)


async def run_ingestion(db: AsyncSession, file_id: str) -> None:
    """Process one file through the full ingestion pipeline."""
    file_row = await db.scalar(select(File).where(File.id == file_id))
    if file_row is None:
        return

    settings = get_settings()
    now = int(time.time())

    async def _mark_processing() -> None:
        file_row.status = "processing"
        file_row.updated_at = now
        await db.commit()

    await run_with_lock_retry(db, _mark_processing)

    try:
        if not file_row.path:
            raise ExtractionError("missing_path", "File has no stored blob path")

        path = Path(file_row.path)
        if not path.is_file():
            raise ExtractionError("missing_blob", f"Blob not found at {file_row.path}")

        extension = Path(file_row.filename).suffix.lower()
        _set_progress(file_id, 0.05)
        # Tesseract/pypdf are blocking: run in a worker thread so the event loop
        # keeps serving status polls, chat streams and other uploads.
        extracted = await asyncio.to_thread(extract_file, path, extension=extension)
        _set_progress(file_id, 0.55)
        confidence = (extracted.meta or {}).get('ocr_page_confidence', {})
        raw_pages = split_pages(extracted.text, extracted.page_starts)
        ocr_pages = {page: raw_pages[int(page) - 1] for page in confidence}
        corrections = await correct_ocr_pages(
            db, file_id=file_id, user_id=file_row.user_id, pages=ocr_pages, confidence=confidence,
        ) if ocr_pages else {}
        # Corrected pages feed chunks/BM25/embeddings and the LLM line proposal; rules and money read raw text.
        search_text, search_starts = retrieval_text(extracted.text, extracted.page_starts, corrections)

        # Pure sync compute — no DB read held across embed/Chroma below.
        _set_progress(file_id, 0.65)
        fields = await asyncio.to_thread(
            extract_spj_fields,
            extracted.text,
            extraction_method=extracted.extraction_method,
            file_id=file_id,
            min_confidence=settings.spj_extract_min_confidence,
        )

        positioned_chunks = split_text_with_offsets(
            search_text,
            chunk_size=settings.chunk_size,
            chunk_overlap=settings.chunk_overlap,
        )
        chunks = [text for _, text in positioned_chunks]
        pages = [
            bisect_right(search_starts, start) or None
            for start, _ in positioned_chunks
        ]
        for row in (extracted.meta or {}).get("receipt_rows", []):
            review = " | Needs review" if row["needs_review"] else ""
            page = f"Page {row.get('page', 1)}"
            qty = row["qty"] if row["qty"] is not None else "unknown"
            row_text = (
                f"{page} | Description: {row['description']} | Qty: {qty}"
                f" | Unit Price: {row['unit_price']} IDR"
                f" | Printed Line Total: {row['printed_total']} IDR{review}"
            )
            if len(row_text) <= settings.chunk_size:
                chunks.append(row_text)
                pages.append(row.get("page"))
        if not chunks:
            raise ExtractionError("empty_chunks", "No chunks produced from extracted text")

        methods = [
            extracted.page_methods[page - 1]
            if page is not None and extracted.page_methods
            else extracted.extraction_method
            for page in pages
        ]

        # Clear previous vectors / chunk rows (reprocess-safe)
        await asyncio.to_thread(delete_file_collection, file_id)

        async def _clear_chunks() -> None:
            await db.execute(delete(DocumentChunk).where(DocumentChunk.file_id == file_id))
            await db.commit()

        await run_with_lock_retry(db, _clear_chunks)

        # Chunks changed → invalidate file BM25 + every KB that includes this file
        kb_ids = list(
            (
                await db.scalars(
                    select(KnowledgeFile.knowledge_id).where(
                        KnowledgeFile.file_id == file_id
                    )
                )
            ).all()
        )
        # Release the read snapshot before embed/Chroma — holding it across
        # MiniLM would keep a SQLite lock open for seconds (the original lock).
        await db.commit()
        invalidate_caches_for_file(file_id, kb_ids)

        chroma_ids = [f"{file_id}:{index}" for index in range(len(chunks))]
        _set_progress(file_id, 0.75)
        embeddings = await asyncio.to_thread(embed_texts, chunks)
        _set_progress(file_id, 0.9)
        metadatas: list[dict[str, Any]] = [
            {
                "file_id": file_id,
                "chunk_index": index,
                "extraction_method": methods[index],
                **({"page": page} if page is not None else {}),
            }
            for index, page in enumerate(pages)
        ]
        collection_name = await asyncio.to_thread(
            upsert_chunks,
            file_id=file_id,
            chunk_ids=chroma_ids,
            texts=chunks,
            embeddings=embeddings,
            metadatas=metadatas,
        )

        now = int(time.time())
        chunk_rows = [
            DocumentChunk(
                id=str(uuid.uuid4()),
                file_id=file_id,
                chunk_index=index,
                page=pages[index],
                text=chunk_text,
                chroma_collection=collection_name,
                chroma_id=chroma_ids[index],
                extraction_method=methods[index],
                meta={"char_count": len(chunk_text)},
                created_at=now,
                updated_at=now,
            )
            for index, chunk_text in enumerate(chunks)
        ]

        async def _persist_ready() -> None:
            ready_row = await db.scalar(select(File).where(File.id == file_id))
            if ready_row is None:
                # Deleted while embedding — drop the collection we just upserted.
                delete_file_collection(file_id)
                return
            db.add_all(chunk_rows)
            meta = dict(ready_row.meta or {})
            meta.update(extracted.meta or {})
            if ready_row.meta and ready_row.meta.get("source_role") == "user_photo":
                meta["source_role"] = "user_photo"
            elif (meta.get("receipt_rows") or meta.get("source") == "image"
                  or extracted.extraction_method in ("ocr:tesseract", "mixed")):
                meta["source_role"] = "receipt_ocr"
            meta["chunk_count"] = len(chunks)
            meta["char_count"] = len(extracted.text)
            meta.pop("error", None)
            meta.pop("error_message", None)
            ready_row.status = "ready"
            ready_row.extraction_method = extracted.extraction_method
            ready_row.ocr_confidence = extracted.ocr_confidence
            meta["ocr_corrected_pages"] = sorted(map(int, corrections))
            ready_row.data = {"text": extracted.text, "fields": fields}
            if search_text != extracted.text:
                ready_row.data = {**ready_row.data, "retrieval_text": search_text}
            ready_row.meta = meta
            ready_row.updated_at = now
            await db.commit()

        await run_with_lock_retry(db, _persist_ready)
        invalidate_caches_for_file(file_id, kb_ids)

    except ExtractionError as exc:
        await db.rollback()
        await _mark_failed(db, file_id, code=exc.code, message=exc.message)
    except Exception as exc:
        await db.rollback()
        await _mark_failed(
            db,
            file_id,
            code="processing_error",
            message=str(exc) or exc.__class__.__name__,
        )


async def _mark_failed(
    db: AsyncSession,
    file_id: str,
    *,
    code: str,
    message: str,
) -> None:
    file_row = await db.scalar(select(File).where(File.id == file_id))
    if file_row is None:
        return
    meta = dict(file_row.meta or {})
    meta["error"] = code
    meta["error_message"] = message

    async def _persist_failed() -> None:
        file_row.status = "failed"
        file_row.meta = meta
        file_row.updated_at = int(time.time())
        await db.commit()

    await run_with_lock_retry(db, _persist_failed)
