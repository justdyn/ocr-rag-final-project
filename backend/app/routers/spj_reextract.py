"""Re-read an SPJ draft's receipts (LLM proposal + store split) without losing manual work."""

from __future__ import annotations

import time
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.dependencies.auth import CurrentUser
from app.models.spj_draft import SpjDraft
from app.routers import spj
from app.services.spj_fields import with_threshold
from app.services.spj_llm_lines import propose_store_lines, receipt_files, reextract_fields
from app.services.spj_package import with_spby_mak_defaults

router = APIRouter(tags=["spj"])


@router.post("/api/spj/drafts/{draft_id}/reextract")
async def reextract_spj_draft(
    draft_id: str,
    current_user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    body: dict[str, Any],
) -> dict[str, Any]:
    """Re-read the draft's receipts: replace OCR rows and the store split, keep manual work."""
    draft = await db.get(SpjDraft, draft_id)
    if draft is None or draft.user_id != current_user.id or not draft.conversation_id:
        raise HTTPException(status_code=404, detail="Draft not found")
    original_fields = draft.fields if isinstance(draft.fields, dict) else {}
    if draft.confirmed:
        raise HTTPException(status_code=409, detail="Draft already confirmed")
    if body.get("revision") != spj._revision(original_fields):
        raise HTTPException(status_code=409, detail="Draf sudah berubah. Muat ulang sebelum membaca ulang nota.")
    files = await spj._draft_members(db, draft.user_id, draft.knowledge_id)
    fresh = spj._build_snapshot(files, package=True)
    known = {row["id"] for row in fresh["evidence"]}
    fresh["program"] = original_fields.get("program")
    fresh["photo_groups"] = [
        {key: value for key, value in group.items() if not key.endswith("_photo") or value in known}
        for group in original_fields.get("photo_groups", []) if isinstance(group, dict)
    ]
    proposed = await propose_store_lines(db, draft, receipt_files(files), fresh)
    fields = reextract_fields(original_fields, proposed, known)
    fields["lines"] = spj._recompute_line_totals(fields["lines"], preserve_blanks=True)
    fields = with_spby_mak_defaults(with_threshold(fields, get_settings().spj_extract_min_confidence))
    result = await db.execute(
        update(SpjDraft)
        .where(SpjDraft.id == draft_id, SpjDraft.confirmed.is_(False), SpjDraft.fields == original_fields)
        .values(fields=fields, updated_at=int(time.time()))
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    if result.rowcount != 1:
        raise HTTPException(status_code=409, detail="Draf sudah berubah. Muat ulang sebelum membaca ulang nota.")
    draft.fields = fields
    return spj._to_body(draft)
