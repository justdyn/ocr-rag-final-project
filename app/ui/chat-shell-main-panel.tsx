/**
 * Main chat column — hero, thread, SSE send (app/ui/ clientEntry, §3.5).
 * Composer attach/implicit-KB lives in chat-shell-composer.tsx (§2.2).
 * Viewport follow / ↓ / generating dots: .docs/prd/prds/chat-viewport.md,
 * and chat-viewport-open-at-bottom.md for open pin / resize.
 */
import { clientEntry, type Handle, type SerializableProps } from 'remix/component'

import { routes } from '../routes.ts'
import { renderChatShellThread } from './chat-shell-thread-view.tsx'
import { chatShellScopeKey } from '../utils/chat-shell-scope.ts'
import { shellChatHref } from '../utils/chat-shell-urls.ts'
import {
  createFollowScrollScheduler,
  distanceFromBottom,
  followAfterScroll,
  followingAfterResize,
  resizeAction,
  scrollFabVisible,
  type ViewportResize,
} from '../utils/chat-scroll.ts'
import {
  animate,
  animateScrollBottom,
  animateScrollFab,
  pinScrollBottom,
  smoothScrollerBusy,
  stopScrollBottom,
} from '../utils/motion.ts'
import {
  cloneInitialMessages,
  newChatLocalId,
  runKnowledgeChatStream,
  type ChatStreamMutableState,
} from '../utils/chat-stream-client.ts'
import type { ChatAttachment, ChatMessage, ChatStreamError } from '../utils/chat-types.ts'
import { planResend, type ResendPlan } from '../utils/chat-resend.ts'
import type { SpjDraftSerializable } from './spj-review-panel.tsx'
import type { SentAttachment } from '../utils/composer-attachments.ts'
import {
  CONVERSATION_UPSERT_EVENT,
  conversationLabel,
  conversationTitleFromQuery,
  type ConversationUpsertDetail,
  dispatchConversationUpsert,
  NEW_CHAT_EVENT,
} from '../utils/new-chat.ts'
import { takePendingChatKnowledge } from '../utils/library-attach.ts'
import { paintGeneratingIndicator, updateDockDepth } from './chat-shell/dock-depth.ts'
import { createReviewerState } from './file-reviewer/reviewer-state.ts'
import { smoothChatScroll } from './chat-shell/chat-lenis.ts'
import { createScrollSurfaces } from './chat-shell/chat-scroll-surfaces.ts'
import { observeChatViewport } from './chat-shell/chat-viewport.ts'

export interface ChatShellMainPanelProps extends SerializableProps {
  authenticated?: boolean
  activeKnowledgeId?: string | null
  activeKnowledgeName?: string | null
  reviewerWidth?: number
  initialConversationId?: string | null
  initialConversationTitle?: string | null
  initialMessages?: ChatMessage[]
  homeGreeting?: string
}

export const ChatShellMainPanel = clientEntry(
  import.meta.url,
  function ChatShellMainPanel(handle: Handle<ChatShellMainPanelProps>) {
    let authenticated = handle.props.authenticated ?? false

    let knowledgeId: string | null = handle.props.activeKnowledgeId ?? null
    let knowledgeName: string | null = handle.props.activeKnowledgeName ?? null
    let conversationId: string | null = handle.props.initialConversationId ?? null
    let conversationTitle = handle.props.initialConversationTitle ?? null
    let messages: ChatMessage[] = cloneInitialMessages(handle.props.initialMessages ?? [])
    let spjDraft: SpjDraftSerializable | null = null
    let spjDraftOpener: HTMLElement | null = null
    // Soft-nav reuses this clientEntry and only patches handle.props. Track the last
    // *props* scope we applied — never bump this for client-only advances (attach /
    // first message), or the next render would clobber them with stale SSR props.
    let appliedFromPropsKey = chatShellScopeKey(knowledgeId, conversationId)

    // Library "Add to chat" stashes scope then soft-navs home — apply once on mount.
    let pendingScope = takePendingChatKnowledge()
    if (pendingScope && !knowledgeId) {
      knowledgeId = pendingScope.id
      knowledgeName = pendingScope.name
      appliedFromPropsKey = chatShellScopeKey(
        handle.props.activeKnowledgeId,
        handle.props.initialConversationId,
      )
    }

    let streaming = false
    let streamError: ChatStreamError | null = null
    let showScopePrompt = false
    let animateLocalIds = new Set<string>()
    let listEl: HTMLElement | null = null
    let scrollFabEl: HTMLElement | null = null
    let generatingEl: HTMLElement | null = null
    let generatingDots: HTMLElement[] = []
    let abortController: AbortController | null = null
    let composerReset = 0
    let shouldAutoFollow = true
    let showScrollFab = false
    let smoothScroll: AbortController | null = null
    let lastScrollTop: number | null = null
    let lastRegionWidth = 0
    let dockDepthAnimation: ReturnType<typeof animate> | undefined
    const reviewer = createReviewerState(handle, () => messages, () => conversationId)

    let followScroll = createFollowScrollScheduler({
      getEl: () => listEl,
      shouldFollow: () => shouldAutoFollow,
      scrollToBottom: (el, mode) => animateScrollBottom(el, mode, syncFabFromMeasure),
      pinToBottom: pinScrollBottom,
      isBusy: () => (listEl ? smoothScrollerBusy(listEl) : false),
    })
    const surfaces = createScrollSurfaces({
      getRegion: () => listEl, getMessages: () => messages,
      getFollowing: () => shouldAutoFollow, setFollowing: (following) => { shouldAutoFollow = following },
      placeNow: followScroll.placeNow, pinNow: followScroll.pinNow,
      syncFab: syncFabFromMeasure, queueTask: (task) => handle.queueTask(task),
    })

    handle.signal.addEventListener('abort', () => {
      abortController?.abort()
      followScroll.cancel()
      dockDepthAnimation?.stop()
      smoothScroll?.abort()
    })

    if (typeof window !== 'undefined') {
      let onNewChat = () => resetToNewChat()
      let onConversationUpsert = (event: Event) => {
        let row = (event as CustomEvent<ConversationUpsertDetail>).detail.conversation
        if (row.id !== conversationId) return
        conversationTitle = row.title
        handle.update()
      }
      window.addEventListener(CONVERSATION_UPSERT_EVENT, onConversationUpsert)
      window.addEventListener(NEW_CHAT_EVENT, onNewChat)
      handle.signal.addEventListener('abort', () => {
        window.removeEventListener(CONVERSATION_UPSERT_EVENT, onConversationUpsert)
        window.removeEventListener(NEW_CHAT_EVENT, onNewChat)
      })
    }

    function syncScrollFab(visible: boolean) {
      if (showScrollFab === visible) return
      showScrollFab = visible
      handle.update()
      handle.queueTask(() => {
        if (scrollFabEl) animateScrollFab(scrollFabEl, visible)
      })
    }

    function syncFabFromMeasure() {
      if (!listEl || listEl.clientHeight === 0) return
      syncScrollFab(scrollFabVisible(distanceFromBottom(listEl), messages.length))
    }

    function openPin() {
      shouldAutoFollow = true
      followScroll.pinNow()
      syncFabFromMeasure()
    }

    function onViewportResize(change: ViewportResize) {
      let rewrapped = listEl?.clientWidth !== lastRegionWidth
      lastRegionWidth = listEl?.clientWidth ?? 0
      // Hidden, the region measures 0 from the bottom; that is not the user reaching it.
      if (!listEl || change.clientHeight === 0 || surfaces.holdWhileColumnsMove()) return
      shouldAutoFollow = followingAfterResize(shouldAutoFollow, distanceFromBottom(listEl))
      let action = resizeAction({ ...change, following: shouldAutoFollow, rewrapped })
      if (action === 'pin') openPin()
      else if (action === 'follow') followScroll.schedule()
      else if (action === 'sync') syncFabFromMeasure()
    }

    function onListScroll() {
      // Hidden under the full-screen reviewer: its zeros must not rewrite lastScrollTop.
      if (!listEl || listEl.clientHeight === 0) return
      let top = listEl.scrollTop
      if ((top > 1) !== ((lastScrollTop ?? 0) > 1)) {
        dockDepthAnimation = updateDockDepth(listEl, top > 1, dockDepthAnimation)
      }
      // Our follow glide fires scroll events too, and lands short of the bottom
      // when content grew mid-glide — skip ours, always honor user scroll-up.
      let distance = distanceFromBottom(listEl)
      let follow = followAfterScroll({
        top,
        lastTop: lastScrollTop,
        distance,
        isProgrammaticScroll: followScroll.isProgrammaticScroll(),
      })
      lastScrollTop = top
      // Scroll anchoring moves a rewrapped thread before the resize observer runs. That is not the user.
      if (follow === null || listEl.clientWidth !== lastRegionWidth) return
      if (!follow) stopScrollBottom(listEl)
      shouldAutoFollow = follow
      syncFabFromMeasure()
    }

    function bindListScroll(node: HTMLElement) {
      if (listEl === node) return
      listEl = node
      lastScrollTop = node.scrollTop
      lastRegionWidth = node.clientWidth
      updateDockDepth(node, lastScrollTop > 1)
      smoothScroll?.abort()
      smoothScroll = new AbortController()
      node.addEventListener('scroll', onListScroll, { passive: true, signal: smoothScroll.signal })
      smoothChatScroll(node, smoothScroll.signal)
      observeChatViewport(node, node.firstElementChild as HTMLElement, onViewportResize, smoothScroll.signal)
      if (messages.length > 0) handle.queueTask(openPin)
    }

    function requestFollowScroll() {
      handle.queueTask(() => {
        if (shouldAutoFollow) followScroll.schedule()
        // Paused: new lines grow the gap without a scroll event, so surface ↓ here.
        else syncFabFromMeasure()
      })
    }

    function jumpToBottom() {
      shouldAutoFollow = true
      syncScrollFab(false)
      handle.queueTask(() => followScroll.followNow())
    }

    function syncGeneratingIndicator(active: boolean) {
      handle.queueTask(() => paintGeneratingIndicator(generatingEl, generatingDots, active))
    }

    /** Shared by a soft-nav to another chat (inside render) and New chat. */
    function clearConversation() {
      reviewer.reset()
      surfaces.reset()
      spjDraft = null
      spjDraftOpener = null
      abortController?.abort()
      abortController = null
      streaming = false
      streamError = null
      showScopePrompt = false
      composerReset += 1
      shouldAutoFollow = true
      syncGeneratingIndicator(false)
    }

    function applyServerScope(props: ChatShellMainPanelProps) {
      clearConversation()
      knowledgeId = props.activeKnowledgeId ?? null
      knowledgeName = props.activeKnowledgeName ?? null
      conversationId = props.initialConversationId ?? null
      conversationTitle = props.initialConversationTitle ?? null
      messages = cloneInitialMessages(props.initialMessages ?? [])
      appliedFromPropsKey = chatShellScopeKey(knowledgeId, conversationId)
      // Runs inside render on a scope change: no handle.update() here.
      if (showScrollFab) { showScrollFab = false; handle.queueTask(() => { if (scrollFabEl) animateScrollFab(scrollFabEl, false) }) }
      if (messages.length > 0) handle.queueTask(openPin)
    }

    function resetToNewChat() {
      clearConversation()
      knowledgeId = null
      knowledgeName = null
      conversationId = null
      conversationTitle = null
      messages = []
      syncScrollFab(false)
      appliedFromPropsKey = chatShellScopeKey(
        handle.props.activeKnowledgeId,
        handle.props.initialConversationId,
      )
      handle.update()
    }

    function onScopeReady(id: string, name: string) {
      knowledgeId = id
      knowledgeName = name
      showScopePrompt = false
      handle.update()
      if (location.pathname !== (conversationId ? shellChatHref(conversationId) : routes.home.href())) window.history.replaceState(null, '', conversationId ? shellChatHref(conversationId) : routes.home.href())
    }

    function onSpjDraftOpen(draft: SpjDraftSerializable, opener: HTMLButtonElement) {
      spjDraft = draft; spjDraftOpener = opener
      handle.update()
    }

    function onSpjDraftClose() { spjDraft = null; handle.update() }
    function onSpjGenerated(message: ChatMessage) {
      if (!messages.some((item) => item.localId === message.localId)) messages = [...messages, message]
      animateLocalIds.add(message.localId)
      handle.update(); requestFollowScroll()
    }

    function sendQuery(query: string, sent: SentAttachment[]) {
      let attachments: ChatAttachment[] = sent.map((row) => ({
        file_id: row.fileId,
        filename: row.filename,
        content_type: null,
        extraction_method: null,
        ocr_confidence: null,
        text_excerpt: null,
      }))
      return runTurn(query, attachments, null)
    }

    /** Retry (same text) or edit (new text) a user turn; later turns are replaced. */
    function resendMessage(localId: string, content: string) {
      if (streaming) return
      let plan = planResend(messages, localId)
      let query = content.trim()
      if (!plan || !query) return
      return runTurn(query, plan.prompt.attachments ?? [], plan)
    }

    async function runTurn(query: string, attachments: ChatAttachment[], resend: ResendPlan | null) {
      if (!query || streaming) return

      if (!authenticated) {
        window.location.href = routes.login.index.href()
        return
      }

      if (!knowledgeId) {
        showScopePrompt = true
        handle.update()
        return
      }

      streamError = null
      showScopePrompt = false
      streaming = true
      shouldAutoFollow = true
      syncScrollFab(false)
      syncGeneratingIndicator(true)

      let userMsg: ChatMessage = {
        localId: newChatLocalId('user'),
        role: 'user',
        content: query,
        sources: [],
        attachments: attachments.length > 0 ? attachments : undefined,
      }
      let assistantMsg: ChatMessage = {
        localId: newChatLocalId('asst'),
        role: 'assistant',
        content: '',
        sources: [],
      }
      let previousMessages = messages
      animateLocalIds.add(userMsg.localId)
      animateLocalIds.add(assistantMsg.localId)
      messages = [...(resend ? resend.prefix : messages), userMsg, assistantMsg]
      handle.update()
      requestFollowScroll()

      abortController?.abort()
      abortController = new AbortController()

      let priorConversationId = conversationId
      let upsertedConversationId: string | null = null
      let lastUpsertedTitle: string | null = null
      let state: ChatStreamMutableState = {
        messages,
        conversationId,
        conversationTitle: null,
        streamError: null,
      }

      function maybeUpsertConversation() {
        if (!state.conversationId) {
          return
        }
        let isNewThread =
          !priorConversationId || priorConversationId !== state.conversationId
        if (!isNewThread && state.conversationTitle == null) {
          return
        }
        let title = state.conversationTitle ?? conversationTitleFromQuery(query)
        if (
          upsertedConversationId === state.conversationId &&
          lastUpsertedTitle === title
        ) {
          return
        }
        upsertedConversationId = state.conversationId
        lastUpsertedTitle = title
        let now = Math.floor(Date.now() / 1000)
        dispatchConversationUpsert({
          conversation: {
            id: state.conversationId,
            title,
            created_at: now,
            updated_at: now,
          },
        })
      }

      try {
        await runKnowledgeChatStream({
          knowledgeId,
          query,
          conversationId,
          attachmentFileIds: attachments.map((row) => row.file_id),
          editFromMessageId: resend?.editFromMessageId,
          state,
          assistantLocalId: assistantMsg.localId,
          signal: abortController.signal,
          onUpdate: () => {
            messages = state.messages
            conversationId = state.conversationId
            streamError = state.streamError
            maybeUpsertConversation()
            if (state.conversationId) {
              if (location.pathname !== shellChatHref(state.conversationId)) window.history.replaceState(null, '', shellChatHref(state.conversationId))
            }
            handle.update()
            requestFollowScroll()
          },
        })
        messages = state.messages
        // The new prompt only gets a server id once the cut is committed; without
        // one the retry/edit was refused (e.g. 409) and the stored thread is unchanged.
        if (resend && !messages.find((item) => item.localId === userMsg.localId)?.messageId) messages = previousMessages
        conversationId = state.conversationId
        streamError = state.streamError
        maybeUpsertConversation()
        if (conversationId) {
          if (location.pathname !== shellChatHref(conversationId)) window.history.replaceState(null, '', shellChatHref(conversationId))
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          streaming = false
          syncGeneratingIndicator(false)
          handle.update()
          return
        }
        streamError = {
          code: 'network',
          detail: 'Could not reach the chat service. Check your connection.',
        }
        if (resend) messages = previousMessages
      }

      streaming = false
      syncGeneratingIndicator(false)
      handle.update()
      requestFollowScroll()
    }

    return () => {
      let propScopeKey = chatShellScopeKey(
        handle.props.activeKnowledgeId,
        handle.props.initialConversationId,
      )
      if (propScopeKey !== appliedFromPropsKey) {
        applyServerScope(handle.props)
      }
      surfaces.onRender(reviewer.props.reviewerMode)

      return renderChatShellThread({
        authenticated, messages, knowledgeId, knowledgeName, conversationId,
        streaming, streamError, composerReset, sendQuery, resendMessage, onScopeReady,
        title: conversationId ? conversationLabel({ title: conversationTitle }) : undefined,
        bindListScroll, showScopePrompt, animateLocalIds, showScrollFab, jumpToBottom,
        onScrollFabRef: (el) => { scrollFabEl = el },
        onGeneratingRef: (el) => { generatingEl = el },
        onDotRef: (index, el) => { if (el) generatingDots[index] = el },
        homeGreeting: handle.props.homeGreeting,
        spjDraft, spjDraftOpener, onSpjDraftOpen, onSpjDraftClose, onSpjGenerated,
        reviewerWidth: handle.props.reviewerWidth,
        ...reviewer.props,
      })
    }
  },
)
