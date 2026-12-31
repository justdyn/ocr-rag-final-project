"""Conversation / message read helpers (history for Remix loaders).

Write path remains in ``app.services.chat``; this module only exposes scoped reads.
No schema migration — uses existing ``conversation`` / ``message`` tables.
"""

from __future__ import annotations


from sqlalchemy import delete, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.conversation import Conversation
from app.models.knowledge import Knowledge
from app.models.message import Message
from app.models.spj_draft import SpjDraft
from app.models.spj_output import SpjOutput
from app.models.user_memory import UserMemory
from app.services.spj_outputs import outputs_by_message, remove_output_dirs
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
    title: str,
) -> ConversationSummary | None:
    """Set the title manually on an owned conversation."""
    convo = await db.scalar(
        select(Conversation).where(Conversation.id == conversation_id)
    )
    if convo is None or convo.user_id != user_id:
        return None
    convo.title = title
    convo.title_source = "manual"
    await db.commit()
    await db.refresh(convo)
    return ConversationSummary.model_validate(convo)


async def delete_conversation(
    db: AsyncSession, *, user_id: str, conversation_id: str
) -> bool:
    """Owner-scoped hard delete of a chat, its messages, SPJ draft and outputs.

    SQLite FKs are not enforced (no ``PRAGMA foreign_keys``), so children go
    explicitly in FK-safe order. Uploaded files, knowledge, chunks and vectors
    belong to the Library and stay. Output files are removed after the commit.
    """
    convo = await db.scalar(
        select(Conversation).where(Conversation.id == conversation_id)
    )
    if convo is None or convo.user_id != user_id:
        return False
    message_ids = select(Message.id).where(Message.conversation_id == conversation_id)
    await db.execute(
        update(UserMemory)
        .where(UserMemory.source_conversation_id == conversation_id)
        .values(source_conversation_id=None)
    )
    await db.execute(
        update(UserMemory)
        .where(UserMemory.source_message_id.in_(message_ids))
        .values(source_message_id=None)
    )
    owned_outputs = or_(
        SpjOutput.conversation_id == conversation_id, SpjOutput.message_id.in_(message_ids)
    )
    purged = [
        (row.draft_id, row.version)
        for row in await db.execute(select(SpjOutput.draft_id, SpjOutput.version).where(owned_outputs))
    ]
    await db.execute(delete(SpjOutput).where(owned_outputs))
    await db.execute(delete(SpjDraft).where(SpjDraft.conversation_id == conversation_id))
    await db.execute(delete(Message).where(Message.conversation_id == conversation_id))
    await db.execute(delete(Conversation).where(Conversation.id == conversation_id))
    await db.commit()
    remove_output_dirs(purged)
    return True


class TruncateError(Exception):
    """Why a retry/edit cut was refused; mapped to ``ChatServiceError`` by the caller."""

    def __init__(self, code: str, message: str, status_code: int) -> None:
        self.code = code
        self.message = message
        self.status_code = status_code
        super().__init__(message)


async def truncate_messages_from(
    db: AsyncSession, *, conversation_id: str, message_id: str
) -> list[str]:
    """Delete a user turn and every message after it, ahead of a retry or edit.

    The cut follows the same ``created_at`` order as ``list_messages_for_conversation``
    so it lands exactly where the UI shows the turn. Memory provenance is detached
    (SET NULL semantics; SQLite FKs are not enforced). A turn that would take an SPJ
    package with it is refused: those outputs are versioned files we never discard
    implicitly. Does not commit; the caller commits with the replacement user turn.
    """
    rows = list(
        (
            await db.scalars(
                select(Message)
                .where(Message.conversation_id == conversation_id)
                .order_by(Message.created_at.asc())
            )
        ).all()
    )
    index = next((i for i, row in enumerate(rows) if row.id == message_id), None)
    if index is None:
        raise TruncateError("message_not_found", "Message not found", 404)
    if rows[index].role != "user":
        raise TruncateError(
            "invalid_edit_target", "Only your own messages can be retried or edited.", 400
        )
    doomed = [row.id for row in rows[index:]]
    has_output = await db.scalar(
        select(SpjOutput.id).where(SpjOutput.message_id.in_(doomed)).limit(1)
    )
    if has_output is not None:
        raise TruncateError(
            "edit_blocked_by_spj_output",
            "This would remove a generated SPJ package. Start a new chat to ask again.",
            409,
        )
    await db.execute(
        update(UserMemory)
        .where(UserMemory.source_message_id.in_(doomed))
        .values(source_message_id=None)
    )
    await db.execute(delete(Message).where(Message.id.in_(doomed)))
    return doomed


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
