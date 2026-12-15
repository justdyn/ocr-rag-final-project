/**
 * Server-side props for unified chat shell sidebar + chat landing (data/, §2.1).
 */
import {
  getConversation,
  getConversationMessages,
  getLastConversationScope,
  listUserConversations,
} from './chat.ts'
import { fetchCurrentUser } from './auth.ts'
import { getKnowledge } from './knowledge.ts'
import type { ConversationSummary, PersistedMessage } from '../utils/chat-types.ts'

export type ShellKnowledgeOption = {
  id: string
  name: string
}

export type ChatShellServerContext = {
  knowledgeBases: ShellKnowledgeOption[]
  activeKnowledgeId: string | null
  activeKnowledgeName: string | null
  /** Chat composer scope — from opened conversation's KB (or explicit preferred). */
  chatKnowledgeId: string | null
  chatKnowledgeName: string | null
  conversations: ConversationSummary[]
  activeConversationId: string | null
  initialConversationTitle: string | null
  initialMessages: PersistedMessage[]
  /** From GET /api/auth/me — sidebar account avatar + label. */
  userId: string
  userName: string
  userEmail: string
  userRole: string
  /** From GET /api/auth/me — profile avatar for sidebar account chip. */
  userProfileImageUrl: string | null
  /** preferredConversationId was set but missing/not owned → controller returns 404. */
  conversationNotFound: boolean
}

/**
 * Hydrate shell chrome for authenticated routes: optional conversation path,
 * sidebar conversations, and optional chat thread.
 *
 * Composer scope (`chatKnowledgeId`) comes from the opened conversation's
 * `knowledge_id` (or an explicit preferred knowledge id). Sidebar history
 * includes all conversations owned by the signed-in user.
 */
export async function loadChatShellServerContext(
  accessToken: string,
  opts: {
    preferredKnowledgeId?: string | null
    preferredConversationId?: string | null
    hydrateChat?: boolean
    signal?: AbortSignal
    requireAccount?: boolean
  } = {},
): Promise<ChatShellServerContext> {
  let chatKnowledgeId: string | null = null
  let chatKnowledgeName: string | null = null
  let knowledgeBases: ShellKnowledgeOption[] = []
  let activeConversationId: string | null = null
  let initialConversationTitle: string | null = null
  let initialMessages: PersistedMessage[] = []
  let conversationMissing = false

  const timeoutMs = 8000

  async function hydratePreferredScope() {
    if (opts.hydrateChat && opts.preferredConversationId) {
      let summary = await getConversation(accessToken, opts.preferredConversationId, timeoutMs)
      if (!summary) {
        conversationMissing = true
      } else {
        activeConversationId = summary.id
        initialConversationTitle = summary.title
        let [messages, record] = await Promise.all([
          getConversationMessages(accessToken, summary.id, timeoutMs),
          summary.knowledge_id
            ? getKnowledge(accessToken, summary.knowledge_id, timeoutMs).catch(() => null)
            : null,
        ])
        // Owned meta with a missing messages payload → empty thread (not 404).
        initialMessages = messages ?? []
        if (record) {
          chatKnowledgeId = record.id
          chatKnowledgeName = record.name
          knowledgeBases = [{ id: record.id, name: record.name }]
        }
      }
    } else if (opts.preferredKnowledgeId) {
      let record = await getKnowledge(accessToken, opts.preferredKnowledgeId, timeoutMs).catch(
        () => null,
      )
      if (record) {
        chatKnowledgeId = record.id
        chatKnowledgeName = record.name
        knowledgeBases = [{ id: record.id, name: record.name }]
      }
    }
  }

  let [last, me, conversations] = await Promise.all([
    !opts.preferredConversationId && !opts.preferredKnowledgeId
      ? getLastConversationScope(accessToken, timeoutMs, opts.signal).catch(() => null)
      : null,
    fetchCurrentUser(accessToken, timeoutMs, opts.signal),
    listUserConversations(accessToken, timeoutMs, opts.signal).catch(() => []),
    hydratePreferredScope(),
  ])
  if (opts.requireAccount && !me.ok) throw new Response(null, { status: me.error.status })

  let activeKnowledgeId = last?.knowledgeId ?? chatKnowledgeId
  let activeKnowledgeName = last?.knowledgeName ?? chatKnowledgeName

  let userId = ''
  let userName = ''
  let userEmail = ''
  let userRole = ''
  let userProfileImageUrl: string | null = null

  if (me.ok) {
    userId = me.data.id
    userName = me.data.name
    userEmail = me.data.email
    userRole = me.data.role
    userProfileImageUrl = me.data.profile_image_url
  }

  return {
    knowledgeBases,
    activeKnowledgeId,
    activeKnowledgeName,
    chatKnowledgeId,
    chatKnowledgeName,
    conversations,
    activeConversationId: conversationMissing ? null : activeConversationId,
    initialConversationTitle: conversationMissing ? null : initialConversationTitle,
    initialMessages: conversationMissing ? [] : initialMessages,
    userId,
    userName,
    userEmail,
    userRole,
    userProfileImageUrl,
    conversationNotFound: conversationMissing,
  }
}
