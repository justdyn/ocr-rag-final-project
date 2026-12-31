"""Versioned SPJ outputs: one assistant message + one spj_output row + files on disk, atomically."""

from __future__ import annotations

import hashlib
import logging
import shutil
import time
import uuid
from pathlib import Path

from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.core.sqlite import SQLITE_LOCK_RETRY_ATTEMPTS, run_with_lock_retry
from app.models.message import Message
from app.models.spj_output import SpjOutput

log = logging.getLogger(__name__)

# kind -> (media type, filename template)
KINDS = {
    "xlsx": ("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "SPBY-v{n}.xlsx"),
    "docx": ("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "SPJ-v{n}.docx"),
    "pdf": ("application/pdf", "Draft-SPJ-v{n}.pdf"),
}
ROOT = "spj_outputs"


def filename(kind: str, version: int) -> str:
    return KINDS[kind][1].format(n=version)


def _relative_dir(draft_id: str, version: int) -> str:
    return f"{ROOT}/{draft_id}/v{version}"


def resolve_path(relative: str) -> Path | None:
    """Absolute path for a stored relative path, or None if it escapes the outputs root."""
    base = (get_settings().data_dir / ROOT).resolve()
    path = (get_settings().data_dir / relative).resolve()
    return path if path.is_relative_to(base) else None


def serialize_output(row: SpjOutput) -> dict:
    return {
        "id": row.id,
        "version": row.version,
        "files": [
            {"kind": kind, "filename": filename(kind, row.version), "size": getattr(row, f"{kind}_size"),
             "href": f"/api/spj/outputs/{row.id}/files/{kind}"}
            for kind in KINDS
        ],
    }


async def get_output_for_user(
    db: AsyncSession, output_id: str, owner_id: str,
) -> SpjOutput | None:
    return await db.scalar(select(SpjOutput).where(
        SpjOutput.id == output_id, SpjOutput.owner_id == owner_id,
    ))


async def outputs_by_message(db: AsyncSession, message_ids: list[str]) -> dict[str, dict]:
    if not message_ids:
        return {}
    rows = await db.scalars(select(SpjOutput).where(SpjOutput.message_id.in_(message_ids)))
    return {row.message_id: serialize_output(row) for row in rows}


def _write_files(draft_id: str, version: int, files: dict[str, bytes]) -> None:
    directory = get_settings().data_dir / _relative_dir(draft_id, version)
    directory.mkdir(parents=True, exist_ok=True)
    for kind, content in files.items():
        (directory / filename(kind, version)).write_bytes(content)


def _remove_dir(draft_id: str, version: int) -> None:
    path = resolve_path(_relative_dir(draft_id, version))
    if path is not None and path != (get_settings().data_dir / ROOT).resolve():
        shutil.rmtree(path, ignore_errors=True)


async def _next_version(db: AsyncSession, draft_id: str) -> int:
    current = await db.scalar(select(func.max(SpjOutput.version)).where(SpjOutput.draft_id == draft_id))
    return (current or 0) + 1


async def create_output(
    db: AsyncSession, *, draft_id: str, conversation_id: str, owner_id: str, files: dict[str, bytes],
) -> tuple[Message, SpjOutput]:
    """Assign max+1, insert message + output in one transaction, then place files before commit.

    Files are written only after the insert has flushed, i.e. after this transaction holds the
    SQLite write lock for that version, so a losing racer never touches the winner's directory.
    Any failure after the flush rolls back the rows and removes the directory.
    """
    result: tuple[Message, SpjOutput] | None = None

    async def attempt() -> None:
        nonlocal result
        version = await _next_version(db, draft_id)
        now = int(time.time())
        message = Message(
            id=str(uuid.uuid4()), conversation_id=conversation_id, role="assistant",
            content=f"Draft SPJ v{version} siap diunduh.", sources=None, attachments=None, created_at=now,
        )
        row = SpjOutput(
            id=str(uuid.uuid4()), draft_id=draft_id, conversation_id=conversation_id, message_id=message.id,
            owner_id=owner_id, version=version, created_at=now,
            **{f"{kind}_{field}": value for kind, content in files.items() for field, value in (
                ("path", f"{_relative_dir(draft_id, version)}/{filename(kind, version)}"),
                ("size", len(content)), ("sha256", hashlib.sha256(content).hexdigest()),
            )},
        )
        db.add(message)
        db.add(row)
        await db.flush()  # unique(draft_id, version) is enforced here, before any file is written
        try:
            await run_in_threadpool(_write_files, draft_id, version, files)
            await db.commit()
        except BaseException:
            await run_in_threadpool(_remove_dir, draft_id, version)
            raise
        result = (message, row)

    for _ in range(SQLITE_LOCK_RETRY_ATTEMPTS):
        try:
            await run_with_lock_retry(db, attempt)
            break
        except IntegrityError:  # another request took this version: recompute and retry
            await db.rollback()
    else:
        raise RuntimeError("Tidak dapat menetapkan versi output SPJ.")
    assert result is not None
    return result


async def purge_outputs(db: AsyncSession, draft_ids: list[str]) -> list[tuple[str, int]]:
    """Delete output rows for these drafts (explicit, no cascade trust).

    Returns (draft_id, version) pairs; call ``remove_output_dirs`` after the commit succeeds.
    """
    if not draft_ids:
        return []
    rows = (await db.execute(
        select(SpjOutput.draft_id, SpjOutput.version).where(SpjOutput.draft_id.in_(draft_ids))
    )).all()
    await db.execute(delete(SpjOutput).where(SpjOutput.draft_id.in_(draft_ids)))
    return [(draft_id, version) for draft_id, version in rows]


def remove_output_dirs(versions: list[tuple[str, int]]) -> None:
    for draft_id, version in versions:
        _remove_dir(draft_id, version)
    for draft_id in {draft_id for draft_id, _ in versions}:
        try:
            (get_settings().data_dir / ROOT / draft_id).rmdir()  # only if now empty
        except OSError:
            pass
