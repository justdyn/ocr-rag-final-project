"""Authenticated file upload, listing, status polling, and deletion (PRD §6)."""

from __future__ import annotations

from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from fastapi.responses import FileResponse as BlobFileResponse
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.database import get_db
from app.dependencies.auth import CurrentUser
from app.schemas.file_preview import DocumentPreview, WorkbookPreview
from app.schemas.files import (
    FileFieldsResponse,
    FileListResponse,
    FileResponse,
    FileStatusResponse,
)
from app.services.files import (
    MIME_BY_EXTENSION,
    FileServiceError,
    create_file_from_upload,
    delete_file_for_user,
    get_file_for_user,
    list_files_for_user_paginated,
    mark_pending_for_reprocess,
)
from app.services.file_preview import PreviewError, preview_file
from app.services.ingestion import clear_progress, get_progress, process_file_by_id
from app.services.spj_fields import compute_document_total
from app.services.spj_outputs import filename as output_filename
from app.services.spj_outputs import get_output_for_user, resolve_path

router = APIRouter(prefix="/api/files", tags=["files"])


def _to_response(file_row) -> FileResponse:
    return FileResponse.model_validate(file_row)


def _status_response(file_row) -> FileStatusResponse:
    meta = file_row.meta or {}
    error = meta.get("error") if file_row.status == "failed" else None
    return FileStatusResponse(
        id=file_row.id,
        status=file_row.status,
        extraction_method=file_row.extraction_method,
        error=error,
        progress=get_progress(file_row.id) if file_row.status in {"pending", "processing"} else None,
    )


@router.post("", response_model=FileResponse, status_code=status.HTTP_201_CREATED)
async def upload_file(
    current_user: CurrentUser,
    background_tasks: BackgroundTasks,
    db: Annotated[AsyncSession, Depends(get_db)],
    file: Annotated[UploadFile, File(description="Document to ingest")],
    source_role: Annotated[str | None, Form()] = None,
) -> FileResponse | JSONResponse:
    """Store blob + pending row, then enqueue background ingestion."""
    try:
        if source_role is not None and (source_role != "user_photo" or Path(file.filename or "").suffix.lower() not in {".png", ".jpg", ".jpeg"}):
            raise HTTPException(status_code=422, detail="Peran sumber file tidak valid.")
        file_row = await create_file_from_upload(
            db, user_id=current_user.id, upload=file, source_role=source_role
        )
    except FileServiceError as exc:
        if exc.code == "file_content_mismatch":
            return JSONResponse(
                status_code=400,
                content={"error": "file_content_mismatch"},
            )
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    background_tasks.add_task(process_file_by_id, file_row.id)
    return _to_response(file_row)


@router.get("", response_model=FileListResponse)
async def list_files(
    current_user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    q: Annotated[str | None, Query(max_length=200)] = None,
    type: Annotated[str, Query(pattern="^(all|images|documents)$")] = "all",
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 10,
) -> FileListResponse:
    rows, total = await list_files_for_user_paginated(
        db,
        user_id=current_user.id,
        q=q,
        file_type=type,
        page=page,
        limit=limit,
    )
    return FileListResponse(
        items=[_to_response(row) for row in rows],
        page=page,
        limit=limit,
        total=total,
        has_more=(page * limit) < total,
    )


@router.get("/{file_id}", response_model=FileResponse)
async def get_file(
    file_id: str,
    current_user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> FileResponse:
    file_row = await get_file_for_user(db, user_id=current_user.id, file_id=file_id)
    if file_row is None:
        raise HTTPException(status_code=404, detail="File not found")
    return _to_response(file_row)


@router.get("/{file_id}/status", response_model=FileStatusResponse)
async def get_file_status(
    file_id: str,
    current_user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> FileStatusResponse:
    file_row = await get_file_for_user(db, user_id=current_user.id, file_id=file_id)
    if file_row is None:
        raise HTTPException(status_code=404, detail="File not found")
    return _status_response(file_row)


@router.get("/{file_id}/fields", response_model=FileFieldsResponse)
async def get_file_fields(
    file_id: str,
    current_user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> FileFieldsResponse:
    """Stored SPJ fields for a ready file; total always recomputed, never trusted stale."""
    file_row = await get_file_for_user(db, user_id=current_user.id, file_id=file_id)
    if file_row is None:
        raise HTTPException(status_code=404, detail="File not found")
    data = file_row.data if isinstance(file_row.data, dict) else {}
    fields = data.get("fields")
    total = (
        compute_document_total(fields)
        if isinstance(fields, dict) and "lines" in fields
        else None
    )
    return FileFieldsResponse(
        id=file_row.id,
        status=file_row.status,
        fields=fields,
        document_total_computed=total,
    )


@router.get("/{file_id}/preview", response_model=WorkbookPreview | DocumentPreview)
async def get_file_preview(
    file_id: str,
    current_user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    response: Response,
) -> dict:
    """Return read-only preview JSON for an uploaded or generated Office file."""
    if file_id.startswith("spj:"):
        output_id, _, kind = file_id.removeprefix("spj:").rpartition(":")
        if not output_id or kind not in {"xlsx", "docx"}:
            raise HTTPException(status_code=404, detail="File not found")
        output = await get_output_for_user(db, output_id, current_user.id)
        path = resolve_path(getattr(output, f"{kind}_path")) if output else None
        filename = output_filename(kind, output.version) if output else ""
    else:
        file_row = await get_file_for_user(db, user_id=current_user.id, file_id=file_id)
        path = Path(file_row.path) if file_row and file_row.path else None
        filename = file_row.filename if file_row else ""
    if path is None:
        raise HTTPException(status_code=404, detail="File not found")
    await db.rollback()  # Release the read transaction before parsing.
    try:
        preview = await run_in_threadpool(preview_file, path, file_id, filename)
    except PreviewError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    response.headers["Cache-Control"] = "private, no-store"
    return preview


@router.get("/{file_id}/content")
async def get_file_content(
    file_id: str,
    current_user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> BlobFileResponse:
    """Serve the stored blob for inline display (attachment thumbnails/modals).

    Ownership-scoped: other users' files and missing blobs read as 404, never 500.
    """
    file_row = await get_file_for_user(db, user_id=current_user.id, file_id=file_id)
    if file_row is None or not file_row.path:
        raise HTTPException(status_code=404, detail="File not found")
    blob = Path(file_row.path)
    if not blob.is_file():
        raise HTTPException(status_code=404, detail="File not found")
    meta = file_row.meta or {}
    extension = Path(file_row.filename).suffix.lower()
    media_type = (
        meta.get("content_type")
        or MIME_BY_EXTENSION.get(extension)
        or "application/octet-stream"
    )
    return BlobFileResponse(
        blob,
        media_type=media_type,
        content_disposition_type="inline",
        headers={"Cache-Control": "private, max-age=300"},
    )


@router.post("/{file_id}/process", response_model=FileResponse)
async def reprocess_file(
    file_id: str,
    current_user: CurrentUser,
    background_tasks: BackgroundTasks,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> FileResponse:
    """Re-enqueue ingestion (e.g. after fixing Tesseract or a failed run)."""
    file_row = await mark_pending_for_reprocess(
        db, user_id=current_user.id, file_id=file_id
    )
    if file_row is None:
        raise HTTPException(status_code=404, detail="File not found")
    background_tasks.add_task(process_file_by_id, file_row.id)
    return _to_response(file_row)


@router.delete("/{file_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_file(
    file_id: str,
    current_user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> None:
    deleted = await delete_file_for_user(db, user_id=current_user.id, file_id=file_id)
    if deleted:
        clear_progress(file_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="File not found")
