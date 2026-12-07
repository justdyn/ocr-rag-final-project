"""Conversation / message read helpers (history for Remix loaders).

Write path remains in ``app.services.chat``; this module only exposes scoped reads.
No schema migration — uses existing ``conversation`` / ``message`` tables.
"""

from __future__ import annotations

import time

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.conversation import Conversation
from app.models.knowledge import Knowledge
from app.models.message import Message
from app.services.spj_outputs import outputs_by_message
from app.schemas.chat import (
    ConversationSummary,
    KnowledgeConversationItem,
    LastConversationScope,
    MessageResponse,
)


async def _owned_knowledge(
    db: AsyncSession, *, user_id: str, knowledge_id: str
) -> Knowledge | None:
    return await db.scalar(
        select(Knowledge).where(
            Knowledge.id == knowledge_id,
            Knowledge.user_id == user_id,
        )
    )


async def list_conversations_for_knowledge(
    db: AsyncSession,
    *,
    user_id: str,
    knowledge_id: str,
) -> list[KnowledgeConversationItem] | None:
    """Return conversation summaries for a KB, or ``None`` if KB missing/not owned.

    Empty list means the KB exists but has no conversations yet (not an error).
    """
    kb = await _owned_knowledge(db, user_id=user_id, knowledge_id=knowledge_id)
    if kb is None:
        return None

    rows = (
        await db.scalars(
            select(Conversation)
            .where(
                Conversation.user_id == user_id,
                Conversation.knowledge_id == knowledge_id,
            )
            .order_by(Conversation.updated_at.desc())
        )
    ).all()

    return [
        KnowledgeConversationItem(
            id=row.id,
            title=row.title,
            title_source=row.title_source,
            title_generated_at=row.title_generated_at,
            created_at=row.created_at,
            updated_at=row.updated_at,
        )
        for row in rows
    ]


async def get_last_conversation_scope(
    db: AsyncSession, *, user_id: str
) -> LastConversationScope | None:
    """Sidebar hydrate scope: KB of the user's most recent conversation.

    Skips unscoped (``knowledge_id IS NULL``) rows and KBs the user no longer
    owns. ``None`` = hydrate nothing (bare new chat, empty sidebar list).
    """
    record = (
        await db.execute(
            select(Conversation.knowledge_id, Knowledge.name)
            .join(Knowledge, Knowledge.id == Conversation.knowledge_id)
            .where(
                Conversation.user_id == user_id,
                Conversation.knowledge_id.is_not(None),
                Knowledge.user_id == user_id,
            )
            .order_by(Conversation.updated_at.desc())
            .limit(1)
        )
    ).first()
    if record is None:
        return None
    knowledge_id, knowledge_name = record
    return LastConversationScope(
        knowledge_id=knowledge_id, knowledge_name=knowledge_name
    )


async def list_conversations_for_user(
    db: AsyncSession, *, user_id: str
) -> list[ConversationSummary]:
    """List owned conversations across all knowledge scopes."""
    rows = await db.scalars(
        select(Conversation)
        .where(Conversation.user_id == user_id)
        .order_by(Conversation.updated_at.desc(), Conversation.id)
    )
    return [ConversationSummary.model_validate(row) for row in rows]


async def get_conversation_for_user(
    db: AsyncSession,
    *,
    user_id: str,
    conversation_id: str,
) -> ConversationSummary | None:
    """Owned conversation metadata (incl. nullable knowledge_id), or ``None``.

    404-not-403 at the router: other users' threads must not leak.
    """
    convo = await db.scalar(
        select(Conversation).where(Conversation.id == conversation_id)
    )
    if convo is None or convo.user_id != user_id:
        return None
    return ConversationSummary.model_validate(convo)


async def rename_conversation(
    db: AsyncSession,
    *,
    user_id: str,
    conversation_id: str,
    title: str,
) -> ConversationSummary | None:
    """Owner-scoped rename; ``title_source='manual'`` locks out auto titles.

    404-not-403 at the router: other users' threads must not leak. Leaves
    ``title_generated_at`` untouched so provenance survives manual edits.
    """
    return await update_conversation(
        db,
        user_id=user_id,
        conversation_id=conversation_id,
        title=title,
    )


async def update_conversation(
    db: AsyncSession,
    *,
    user_id: str,
    conversation_id: str,
    title: str | None = None,
    llm_model: str | None = None,
) -> ConversationSummary | None:
    """Owner-scoped PATCH for title and/or llm_model.

    Passing ``title`` (even after strip) sets ``title_source='manual'``.
    ``llm_model`` stores the generalist id for subsequent generations.
    """
    convo = await db.scalar(
        select(Conversation).where(Conversation.id == conversation_id)
    )
    if convo is None or convo.user_id != user_id:
        return None
    if title is not None:
        convo.title = title
        convo.title_source = "manual"
    if llm_model is not None:
        convo.llm_model = llm_model
    convo.updated_at = int(time.time())
    await db.commit()
    await db.refresh(convo)
    return ConversationSummary.model_validate(convo)


async def list_messages_for_conversation(
    db: AsyncSession,
    *,
    user_id: str,
    conversation_id: str,
) -> list[MessageResponse] | None:
    """Return ordered messages, or ``None`` if conversation missing/not owned.

    Uses 404-not-403 semantics at the router: existence of other users' threads
    must not leak. Empty list is a valid owned conversation with no messages.
    """
    convo = await get_conversation_for_user(
        db, user_id=user_id, conversation_id=conversation_id
    )
    if convo is None:
        return None

    rows = (
        await db.scalars(
            select(Message)
            .where(Message.conversation_id == conversation_id)
            .order_by(Message.created_at.asc())
        )
    ).all()

    outputs = await outputs_by_message(db, [row.id for row in rows if row.role == "assistant"])
    return [
        MessageResponse(
            id=row.id,
            conversation_id=row.conversation_id,
            role=row.role,
            content=row.content,
            sources=row.sources,
            attachments=row.attachments,
            spj_output=outputs.get(row.id),
            created_at=row.created_at,
        )
        for row in rows
    ]
