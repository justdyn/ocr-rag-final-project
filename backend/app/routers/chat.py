"""RAG-grounded chat completions — SSE streaming or JSON (PRD §3.4 / §6)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.services.chat_attachment_wait import wait_for_chat_attachments
from app.dependencies.auth import CurrentUser
from app.schemas.chat import ChatCompletionRequest, ChatCompletionResponse
from app.services import chat
from app.services.chat import (
    ChatServiceError,
    complete_chat_json,
    prepare_chat,
    format_sse,
    stream_chat_events,
)

router = APIRouter(prefix="/api/chat", tags=["chat"])


@router.post("/completions", response_model=None)
async def chat_completions(
    body: ChatCompletionRequest,
    current_user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> StreamingResponse | ChatCompletionResponse:
    """Retrieve hybrid chunks, inject into LLM prompt, stream or return JSON.

    SSE event order when ``stream=true``:
    1. ``sources`` — structured citation list (before any tokens)
    2. ``token`` — one or more ``{"delta": "..."}`` frames
    3. ``done`` — ``conversation_id`` / ``message_id``
    On failure: ``error`` (and optionally ``done`` with ``incomplete`` if partial text).
    """
    user_id = current_user.id

    async def prepare(session):
        return await prepare_chat(
            session,
            user_id=user_id,
            scope_type=body.scope_type,
            scope_id=body.scope_id,
            query=body.query,
            conversation_id=body.conversation_id,
            k=body.k,
            attachment_file_ids=body.attachment_file_ids,
            edit_from_message_id=body.edit_from_message_id,
        )
    if not body.stream or not body.attachment_file_ids:
        try:
            prepared, provider = await prepare(db)
            if not body.stream:
                return await complete_chat_json(db, prepared=prepared, provider=provider)
        except ChatServiceError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
        events = stream_chat_events(prepared=prepared, provider=provider)
    else:
        await db.rollback()

        async def events_after_wait():
            try:
                async for frame in wait_for_chat_attachments(
                    user_id, body.scope_type, body.scope_id,
                    body.conversation_id, body.attachment_file_ids,
                ):
                    yield frame
                async with chat.AsyncSessionLocal() as session:
                    prepared, provider = await prepare(session)
            except ChatServiceError as exc:
                yield format_sse("error", {"code": exc.code, "detail": exc.message})
                return
            async for frame in stream_chat_events(prepared=prepared, provider=provider):
                yield frame

        events = events_after_wait()

    return StreamingResponse(
        events,
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
