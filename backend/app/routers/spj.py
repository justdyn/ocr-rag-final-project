"""Conversation-scoped SPJ drafts and confirmed package downloads."""

from __future__ import annotations

import hashlib
import json
import time
from pathlib import Path
from typing import Literal
from typing import Annotated, Any
from uuid import uuid4

from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.responses import FileResponse, HTMLResponse, Response
from starlette.concurrency import run_in_threadpool
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.dependencies.auth import CurrentUser
from app.models.conversation import Conversation
from app.models.file import File
from app.models.knowledge import Knowledge, KnowledgeFile
from app.models.spj_draft import SpjDraft
from app.core.config import get_settings
from app.services.spj_revision import RevisionPrompt, propose_revision
from app.services.spj_slot_suggestions import suggest_draft_slots
from app.services.spj_llm_lines import receipt_files, suggest_draft_lines
from app.services.spj_lines import edit_package_lines
from app.services.spj_evidence import apply_package_edits, evidence_metadata, retain_suggested_slots
from app.services.spj_package import (
    DEFAULT_SPBY_MAK, PackageError, freeze_package, prepare_package, spby_documents, spby_summary,
    validate_photo_files, with_spby_mak_defaults,
)
from app.services.spj_fields import (
    compute_document_total,
    extract_spby_header,
    render_accountability_stub,
    spby_header_line,
    with_threshold,
)

router = APIRouter(tags=["spj"])


async def _get_owned_kb(db: AsyncSession, user_id: str, knowledge_id: str) -> Knowledge:
    kb = await db.get(Knowledge, knowledge_id)
    if kb is None or kb.user_id != user_id:
        raise HTTPException(status_code=404, detail="Knowledge not found")
    return kb


def _build_snapshot(member_files: list[File], *, package: bool = False) -> dict[str, Any]:
    """Concat ready member files' stored `data.fields`: lines in file order,
    first non-null vendor/date wins. Files without parseable fields are skipped.
    Fall back to a SPBY header line before applying the confidence threshold."""
    lines: list[dict[str, Any]] = []
    member_text: list[str] = []
    vendor: str | None = None
    date: str | None = None
    for row in member_files:
        if row.status != "ready" or not isinstance(row.data, dict):
            continue
        if evidence_metadata(row)["source_role"] == "user_photo":
            continue  # a shop sign in a store photo is not receipt evidence
        text = row.data.get("text")
        if isinstance(text, str):
            member_text.append(text)
        fields = row.data.get("fields")
        if not isinstance(fields, dict) or "lines" not in fields:
            continue
        for line in fields.get("lines") or []:
            lines.append({**line, "file_id": row.id, "source": "ocr"} if package else line)
        vendor = vendor if vendor is not None else fields.get("vendor")
        date = date if date is not None else fields.get("date")
    if not lines:
        header_line = spby_header_line("\n".join(member_text))
        if header_line is not None:
            lines.append({**header_line, "source": "ocr"} if package else header_line)
    snapshot = {"vendor": vendor, "date": date, "currency": "IDR", "lines": lines}
    if package:
        header = extract_spby_header("\n".join(member_text))
        snapshot.update({
            "evidence": [evidence_metadata(row) for row in member_files],
            "ready_evidence_ids": [row.id for row in member_files if row.status == "ready"],
            "payee": header["payee"] or vendor,
            "number": header["nomor"],
            "mak": DEFAULT_SPBY_MAK,
            "date": header["date"] or date,
        })
    return with_threshold(snapshot, get_settings().spj_extract_min_confidence)


def _to_body(draft: SpjDraft) -> dict[str, Any]:
    fields = draft.fields if isinstance(draft.fields, dict) else {}
    lines = fields.get("lines")
    total = compute_document_total({"lines": lines}) if isinstance(lines, list) else 0
    view_fields = with_spby_mak_defaults(fields) if draft.conversation_id and not draft.confirmed else draft.fields
    return {
        "id": draft.id,
        "knowledge_id": draft.knowledge_id,
        "conversation_id": draft.conversation_id,
        "fields": view_fields,
        **({"spby_default_mak": DEFAULT_SPBY_MAK} if draft.conversation_id else {}),
        "document_total_computed": total,
        "confirmed": draft.confirmed,
        "revision": _revision(fields),
        "spby_summaries": [spby_summary(doc) for doc in spby_documents(fields)] if draft.conversation_id else [],
    }


@router.post("/api/knowledge/{knowledge_id}/spj/draft")
async def create_spj_draft(
    knowledge_id: str,
    current_user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, Any]:
    return await _create_draft(db, current_user.id, knowledge_id)


@router.post("/api/conversations/{conversation_id}/spj/draft")
async def open_conversation_draft(
    conversation_id: str,
    current_user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, Any]:
    conversation = await db.get(Conversation, conversation_id)
    if conversation is None or conversation.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Conversation not found")
    existing = select(SpjDraft).where(
        SpjDraft.conversation_id == conversation_id, SpjDraft.user_id == current_user.id
    )
    draft = await db.scalar(existing)
    if draft is not None:
        if not draft.confirmed and conversation.knowledge_id == draft.knowledge_id:
            await _sync_draft_evidence(db, draft)
        return _to_body(draft)
    if conversation.knowledge_id is None:
        raise HTTPException(status_code=422, detail="Attach evidence to this chat first")
    try:
        return await _create_draft(db, current_user.id, conversation.knowledge_id, conversation_id)
    except IntegrityError:
        await db.rollback()
        draft = await db.scalar(existing)
        if draft is None:
            raise
        return _to_body(draft)


async def _create_draft(
    db: AsyncSession, user_id: str, knowledge_id: str, conversation_id: str | None = None
) -> dict[str, Any]:
    await _get_owned_kb(db, user_id, knowledge_id)
    member_files = await _draft_members(db, user_id, knowledge_id)
    now = int(time.time())
    draft = SpjDraft(
        id=str(uuid4()),
        user_id=user_id,
        knowledge_id=knowledge_id,
        conversation_id=conversation_id,
        fields=_build_snapshot(member_files, package=conversation_id is not None),
        confirmed=False,
        created_at=now,
        updated_at=now,
    )
    db.add(draft)
    await db.commit()
    if conversation_id is not None:
        await suggest_draft_lines(db, draft, receipt_files(member_files),
                                  min_confidence=get_settings().spj_extract_min_confidence)
    await suggest_draft_slots(
        db,
        draft,
        [row.data["text"] for row in member_files
         if isinstance(row.data, dict) and isinstance(row.data.get("text"), str)],
        min_confidence=get_settings().spj_extract_min_confidence,
    )
    return _to_body(draft)


async def _draft_members(db: AsyncSession, user_id: str, knowledge_id: str) -> list[File]:
    statement = (
        select(File)
        .join(KnowledgeFile, KnowledgeFile.file_id == File.id)
        .where(KnowledgeFile.knowledge_id == knowledge_id, File.user_id == user_id)
        .order_by(KnowledgeFile.created_at, File.created_at, File.id)
    )
    return list((await db.scalars(statement)).all())


async def _sync_draft_evidence(db: AsyncSession, draft: SpjDraft) -> None:
    files = await _draft_members(db, draft.user_id, draft.knowledge_id)
    before = draft.fields
    fresh = _build_snapshot(files, package=True)
    if (fresh["evidence"] == before.get("evidence")
            and fresh["ready_evidence_ids"] == before.get("ready_evidence_ids")):
        return
    known = {row["id"] for row in fresh["evidence"]}
    already_ready = set(before.get("ready_evidence_ids", []))
    lines = [line for line in before["lines"] if line.get("file_id", "") in known or not line.get("file_id")]
    lines += [
        line for line in fresh["lines"]
        if line.get("file_id") and line["file_id"] not in already_ready
        and before.get("evidence_roles", {}).get(line["file_id"]) not in ("store_photo", "goods_photo")
    ]
    if not lines:
        lines = fresh["lines"]
    fields = {**fresh, **before,
              "evidence": fresh["evidence"], "ready_evidence_ids": fresh["ready_evidence_ids"], "lines": lines}
    if "evidence_roles" in before:
        fields["evidence_roles"] = {key: role for key, role in before["evidence_roles"].items() if key in known}
    if "evidence_ids" in before:
        fields["evidence_ids"] = [file_id for file_id in before["evidence_ids"] if file_id in known]
    if "evidence_notes" in before:
        fields["evidence_notes"] = {key: note for key, note in before["evidence_notes"].items() if key in known}
    fields["photo_groups"] = [
        {key: ("" if key.endswith("_photo") and value not in known else value) for key, value in group.items()}
        for group in before.get("photo_groups", [])
    ] if "photo_groups" in before else fresh.get("photo_groups", [{}])
    for key in ("payee", "number", "mak", "date", "vendor"):
        if not fields.get(key):
            fields[key] = fresh.get(key)
    fields = with_threshold(fields, get_settings().spj_extract_min_confidence)
    await db.execute(
        update(SpjDraft)
        .where(SpjDraft.id == draft.id, SpjDraft.confirmed.is_(False), SpjDraft.fields == before)
        .values(fields=fields, updated_at=int(time.time()))
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    await db.refresh(draft)


@router.get("/api/spj/drafts/{draft_id}")
async def get_spj_draft(
    draft_id: str,
    current_user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, Any]:
    draft = await db.get(SpjDraft, draft_id)
    if draft is None or draft.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Draft not found")
    return _to_body(draft)


@router.post("/api/spj/drafts/{draft_id}/confirm")
async def confirm_spj_draft(
    draft_id: str,
    current_user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    revision: Annotated[str | None, Header(alias="X-SPJ-Revision")] = None,
) -> dict[str, Any]:
    draft = await db.get(SpjDraft, draft_id)
    if draft is None or draft.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Draft not found")
    fields = draft.fields if isinstance(draft.fields, dict) else {}
    if fields.get("below_threshold"):
        raise HTTPException(status_code=422, detail="Confidence below threshold")
    if draft.confirmed:
        return _to_body(draft)
    if draft.conversation_id:
        version_token, _, digest = (revision or "").partition(".")
        if version_token != _revision(fields) or len(digest) != 64:
            raise HTTPException(status_code=409, detail="Preview the current PDF before confirming")
        _require_package_fields(fields)
        await _check_draft_photos(db, draft, fields)
        original_fields = draft.fields
        await db.commit()
        version = uuid4().hex
        try:
            frozen = await run_in_threadpool(freeze_package, draft_id, version, digest)
            if not frozen:
                raise HTTPException(status_code=409, detail="Buka kembali pratinjau PDF sebelum konfirmasi.")
        except PackageError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        result = await db.execute(
            update(SpjDraft)
            .where(SpjDraft.id == draft_id, SpjDraft.confirmed.is_(False), SpjDraft.fields == original_fields)
            .values(fields={**with_spby_mak_defaults(fields), "package_version": version},
                    confirmed=True, updated_at=int(time.time()))
            .execution_options(synchronize_session=False)
        )
        if not result.rowcount:
            await db.rollback()
            for extension in ("zip", "pdf"):
                _artifact_path(draft_id, version, extension).unlink(missing_ok=True)
            raise HTTPException(status_code=409, detail="Draft changed during confirmation. Reload and review it.")
        await db.commit()
        await db.refresh(draft)
        return _to_body(draft)
    draft.confirmed = True
    draft.updated_at = int(time.time())
    await db.commit()
    return _to_body(draft)


def _recompute_line_totals(lines: list[dict[str, Any]], *, preserve_blanks: bool = False) -> list[dict[str, Any]]:
    """Recompute totals in code, retaining blanks in editable package drafts."""
    out: list[dict[str, Any]] = []
    for line in lines:
        if not isinstance(line, dict):
            continue
        if preserve_blanks:
            try:
                qty = int(line["qty"]) if line.get("qty") is not None else None
            except (TypeError, ValueError, OverflowError):
                qty = None
            try:
                unit_price = int(line["unit_price"]) if line.get("unit_price") is not None else None
            except (TypeError, ValueError, OverflowError):
                unit_price = None
            qty = max(0, qty) if qty is not None else None
            unit_price = max(0, unit_price) if unit_price is not None else None
        else:
            try:
                qty = max(0, int(line.get("qty", 1)))
            except (TypeError, ValueError, OverflowError):
                qty = 1
            try:
                unit_price = max(0, int(line.get("unit_price", 0) or 0))
            except (TypeError, ValueError, OverflowError):
                unit_price = 0
        new_line = dict(line)
        new_line["qty"] = qty
        new_line["unit_price"] = unit_price
        new_line["line_total"] = qty * unit_price if qty is not None and unit_price is not None else None
        out.append(new_line)
    return out


@router.post("/api/spj/drafts/{draft_id}/suggest")
async def suggest_spj_revision(
    draft_id: str, current_user: CurrentUser, body: RevisionPrompt,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    draft = await db.get(SpjDraft, draft_id)
    if draft is None or draft.user_id != current_user.id or not draft.conversation_id:
        raise HTTPException(status_code=404, detail="Draft not found")
    if draft.confirmed:
        raise HTTPException(status_code=409, detail="Draft already confirmed")
    revision = _revision(draft.fields)
    return {**await propose_revision(db, draft, body.instruction), "revision": revision}


@router.patch("/api/spj/drafts/{draft_id}")
async def update_spj_draft(
    draft_id: str,
    current_user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    body: dict[str, Any],
) -> dict[str, Any]:
    draft = await db.get(SpjDraft, draft_id)
    if draft is None or draft.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Draft not found")
    if draft.confirmed:
        raise HTTPException(status_code=409, detail="Draft already confirmed")

    lines = body.get("lines")
    if not isinstance(lines, list):
        raise HTTPException(status_code=422, detail="Invalid draft line items")
    fields = draft.fields if isinstance(draft.fields, dict) else {}
    fields = dict(fields)
    original_fields = draft.fields
    if "revision" in body and body["revision"] != _revision(original_fields):
        raise HTTPException(status_code=409, detail="Draf sudah berubah. Muat ulang sebelum mengedit.")
    if draft.conversation_id:
        lines = edit_package_lines(fields.get("lines", []), lines)
    fields["lines"] = _recompute_line_totals(lines, preserve_blanks=bool(draft.conversation_id))
    if draft.conversation_id:
        requested = body.get("evidence_ids")
        if isinstance(requested, list) and all(isinstance(file_id, str) for file_id in requested):
            known = {item["id"] for item in fields.get("evidence", [])}
            added = set(requested) - known
            if added:
                fields["evidence"] = [*fields.get("evidence", []), *(
                    evidence_metadata(row) for row in await _draft_members(db, draft.user_id, draft.knowledge_id)
                    if row.id in added
                )]
        apply_package_edits(fields, body)
        retain_suggested_slots(fields, original_fields)
        await _check_draft_photos(db, draft, fields)
        fields = with_spby_mak_defaults(fields)
    result = await db.execute(
        update(SpjDraft)
        .where(SpjDraft.id == draft_id, SpjDraft.confirmed.is_(False), SpjDraft.fields == original_fields)
        .values(fields=fields, updated_at=int(time.time()))
        .execution_options(synchronize_session=False)
    )
    if not result.rowcount:
        raise HTTPException(status_code=409, detail="Draft changed. Reload and review it.")
    await db.commit()
    await db.refresh(draft)
    return _to_body(draft)


@router.get("/api/spj/drafts/{draft_id}/export")
async def export_spj_draft(
    draft_id: str,
    current_user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    format: Literal["pdf", "zip"] = "pdf",
    preview: bool = False,
) -> Response:
    draft = await db.get(SpjDraft, draft_id)
    if draft is None or draft.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Draft not found")
    fields = draft.fields if isinstance(draft.fields, dict) else {}
    if fields.get("below_threshold"):
        raise HTTPException(status_code=422, detail="Confidence below threshold")
    if draft.conversation_id:
        if preview and format == "pdf" and not draft.confirmed:
            _require_package_fields(fields)
            evidence = await _package_evidence(db, draft, fields)
            await db.commit()
            try:
                content, digest = await run_in_threadpool(prepare_package, draft_id, fields, evidence)
            except PackageError as exc:
                raise HTTPException(status_code=503, detail=str(exc)) from exc
            return Response(content, media_type="application/pdf", headers={
                "Cache-Control": "private, no-store", "X-SPJ-Revision": f"{_revision(fields)}.{digest}",
            })
        if not draft.confirmed:
            raise HTTPException(status_code=409, detail="Draft not confirmed")
        path = _artifact_path(draft.id, fields["package_version"], format)
        if not path.is_file():
            raise HTTPException(status_code=404, detail="Confirmed package file is missing")
        return FileResponse(path, media_type=f"application/{format}",
                            filename=f"spj-{draft.id}.{format}",
                            headers={"Cache-Control": "private, no-store"})
    if not draft.confirmed:
        raise HTTPException(status_code=409, detail="Draft not confirmed")
    total = compute_document_total(fields)
    html = render_accountability_stub(fields, total)
    return HTMLResponse(
        content=html,
        headers={"Content-Disposition": f'attachment; filename="spj-{draft_id}.html"'},
    )



def _revision(fields: dict) -> str:
    return hashlib.sha256(json.dumps(fields, sort_keys=True).encode("utf-8")).hexdigest()


def _artifact_path(draft_id: str, version: str, extension: str) -> Path:
    return get_settings().data_dir / "spj-exports" / f"{draft_id}-{version}.{extension}"


def _require_package_fields(fields: dict) -> None:
    labels = {"date": "Tanggal", "payee": "Kepada", "purpose": "Untuk Pembayaran", "recipient_nip": "NIP penerima"}
    for index, document in enumerate(spby_documents(fields), 1):
        missing = [label for key, label in labels.items() if not str(document.get(key) or "").strip()]
        if not document["lines"]:
            missing.append("transaksi")
        if missing:
            raise HTTPException(status_code=422, detail=f"Lengkapi SPBY {index}: {', '.join(missing)}.")
    groups = fields.get("photo_groups") or []
    roles = fields.get("evidence_roles", {})
    if not groups or any(
        not group.get(key) or roles.get(group[key]) != key
        for group in groups for key in ("store_photo", "goods_photo")
    ):
        raise HTTPException(status_code=422, detail="Select a store and goods photo for each documentation block")


async def _check_draft_photos(db, draft, fields) -> None:
    ids = list(dict.fromkeys(
        group[key] for group in fields["photo_groups"] for key in ("store_photo", "goods_photo") if group[key]
    ))
    if ids:
        evidence = await _package_evidence(db, draft, fields, ids)
        try:
            await run_in_threadpool(validate_photo_files, evidence)
        except PackageError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc


async def _package_evidence(db: AsyncSession, draft: SpjDraft, fields: dict,
                            ids: list[str] | None = None) -> dict[str, tuple[str, Path]]:
    if ids is None:
        ids = fields.get("evidence_ids", [row["id"] for row in fields.get("evidence", [])])
    rows = (await db.scalars(
        select(File)
        .join(KnowledgeFile, KnowledgeFile.file_id == File.id)
        .where(File.id.in_(ids), File.user_id == draft.user_id,
               KnowledgeFile.knowledge_id == draft.knowledge_id)
    )).all()
    assigned = {
        group.get(slot) for group in fields.get("photo_groups", [])
        for slot in ("store_photo", "goods_photo")
    }
    if any(row.id in assigned and (
        evidence_metadata(row)["source_role"] == "receipt_ocr" or evidence_metadata(row)["receipt_hint"]
    ) for row in rows):
        raise HTTPException(status_code=422, detail="Foto nota tidak boleh dipakai sebagai foto toko/barang (terdeteksi sebagai nota/OCR).")
    files = {row.id: (row.filename, Path(row.path)) for row in rows if row.path}
    if any(file_id not in files or not files[file_id][1].is_file() for file_id in ids):
        raise HTTPException(status_code=409, detail="Evidence is missing from this chat. Update the draft selection.")
    return {file_id: files[file_id] for file_id in ids}
