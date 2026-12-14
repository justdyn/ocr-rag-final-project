"""Wait for turn attachments within the authorized conversation scope."""

import asyncio

from sqlalchemy import select

from app.core.config import get_settings
from app.models.conversation import Conversation
from app.models.file import File
from app.models.knowledge import Knowledge, KnowledgeFile
from app.services import chat


async def wait_for_chat_attachments(user_id, scope_type, scope_id, conversation_id, file_ids):
    ids = list(dict.fromkeys(file_ids))
    waiting = ids
    previous = None
    state = "failed"
    message = "An attachment is unavailable in this chat. Attach it again and retry."
    loop = asyncio.get_running_loop()
    deadline = loop.time() + get_settings().attachment_wait_timeout_s
    while True:
        try:
            async with asyncio.timeout_at(deadline):
                async with chat.AsyncSessionLocal() as db:
                    if scope_type != "knowledge":
                        break
                    if conversation_id:
                        scope = await db.scalar(select(Conversation.knowledge_id).where(
                            Conversation.id == conversation_id, Conversation.user_id == user_id,
                        ))
                        if scope != scope_id:
                            waiting = []
                            break
                    statuses = dict((await db.execute(
                        select(File.id, File.status).join(KnowledgeFile, KnowledgeFile.file_id == File.id)
                        .join(Knowledge, Knowledge.id == KnowledgeFile.knowledge_id)
                        .where(File.id.in_(ids), File.user_id == user_id, Knowledge.id == scope_id, Knowledge.user_id == user_id)
                    )).all())
        except TimeoutError:
            state = "timeout"
            message = "Attachment processing timed out. Wait for processing to finish and retry."
            break
        if len(statuses) != len(ids):
            waiting = []
            break
        waiting = [file_id for file_id in ids if statuses[file_id] != "ready"]
        if any(statuses[file_id] == "failed" for file_id in waiting):
            message = "An attachment failed to process. Remove it or upload it again."
            break
        if not waiting:
            if previous is not None:
                yield chat.format_sse("attachments", {"waiting": [], "state": "ready"})
            return
        if waiting != previous:
            previous = waiting
            yield chat.format_sse("attachments", {"waiting": waiting, "state": "waiting"})
        await asyncio.sleep(min(0.4, max(0, deadline - loop.time())))

    yield chat.format_sse("attachments", {"waiting": waiting, "state": state, "error": message})
    raise chat.ChatServiceError(f"attachments_{state}", message, 409)
