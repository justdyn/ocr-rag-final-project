"""Generate versioned SPJ packages into the chat, and download them (owner-scoped)."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.database import get_db
from app.dependencies.auth import CurrentUser
from app.models.spj_draft import SpjDraft
from app.routers.spj import _package_evidence, _require_package_fields, update_spj_draft
from app.services.spj_outputs import KINDS, create_output, filename, get_output_for_user, resolve_path, serialize_output
from app.services.spj_package import PackageError, build_package_files

router = APIRouter(tags=["spj"])


@router.post("/api/spj/drafts/{draft_id}/generate")
async def generate_spj_output(
    draft_id: str,
    current_user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    body: dict[str, Any],
) -> dict[str, Any]:
    draft = await db.get(SpjDraft, draft_id)
    if draft is None or draft.user_id != current_user.id or not draft.conversation_id:
        raise HTTPException(status_code=404, detail="Draft not found")
    if not draft.confirmed:
        # Same save as the review page: validates, recomputes every total server-side (client totals ignored).
        await update_spj_draft(draft_id, current_user, db, body)
        await db.refresh(draft)
        raise HTTPException(status_code=409, detail="Draft not confirmed")
    fields = draft.fields if isinstance(draft.fields, dict) else {}
    if fields.get("below_threshold"):
        raise HTTPException(status_code=422, detail="Confidence below threshold")
    _require_package_fields(fields)
    evidence = await _package_evidence(db, draft, fields)
    conversation_id = draft.conversation_id
    await db.commit()  # no read transaction is held across the conversion
    try:
        files = await run_in_threadpool(build_package_files, fields, evidence)
    except PackageError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    message, output = await create_output(
        db, draft_id=draft_id, conversation_id=conversation_id, owner_id=current_user.id, files=files,
    )
    return {
        "message": {
            "id": message.id, "conversation_id": message.conversation_id, "role": message.role,
            "content": message.content, "created_at": message.created_at,
        },
        "spj_output": serialize_output(output),
    }


@router.get("/api/spj/outputs/{output_id}/files/{kind}")
async def download_spj_output(
    output_id: str,
    kind: Literal["xlsx", "docx", "pdf"],
    current_user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> FileResponse:
    row = await get_output_for_user(db, output_id, current_user.id)
    if row is None:
        raise HTTPException(status_code=404, detail="Output not found")
    path = resolve_path(getattr(row, f"{kind}_path"))
    if path is None or not path.is_file():
        raise HTTPException(status_code=404, detail="Output file is missing")
    return FileResponse(path, media_type=KINDS[kind][0], filename=filename(kind, row.version),
                        headers={"Cache-Control": "private, no-store"})
