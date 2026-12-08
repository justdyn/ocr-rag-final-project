import { ref } from 'remix/component'
import { ChatDockControls } from './chat-dock-controls.tsx'
import { ChatMessageBubble } from './chat-message-bubble.tsx'
import type { SpjDraftSerializable } from './spj-review-panel.tsx'
import { ChatHero } from './chat-shell/chat-hero.tsx'
import { renderSpjDraftDialog } from './chat-shell/spj-draft-dialog.tsx'
import { ShellMainHeader } from './chat-shell/main-header.tsx'
import { ChatShellComposer } from './chat-shell-composer.tsx'
import {
  chatColumnStyle,
  chatScrollRegionStyle,
  chatThreadHiddenStyle,
  chatThreadStyle,
  composerDockStyle,
  emptyStageHiddenStyle,
  emptyStageStyle,
  mainStyle,
  scopePromptBodyStyle,
  scopePromptStyle,
  scopePromptTitleStyle,
  shellAlertStyle,
} from './styles/chat-shell/main-styles.ts'
import { SHELL_COPY } from '../utils/chat-shell-copy.ts'
import { chatErrorBannerCopy } from '../utils/chat-stream-client.ts'
import type { ChatMessage, ChatStreamError } from '../utils/chat-types.ts'
import type { SentAttachment } from '../utils/composer-attachments.ts'

export function renderChatShellThread({
  authenticated,
  messages,
  knowledgeId,
  knowledgeName,
  conversationId,
  streaming,
  streamError,
  composerReset,
  sendQuery,
  onScopeReady,
  title,
  bindListScroll,
  showScopePrompt,
  animateLocalIds,
  showScrollFab,
  jumpToBottom,
  onScrollFabRef,
  onGeneratingRef,
  onDotRef,
  spjDraft,
  spjDraftOpener,
  onSpjDraftOpen,
  onSpjDraftClose,
  onSpjGenerated,
  homeGreeting,
}: {
  authenticated: boolean
  messages: ChatMessage[]
  knowledgeId: string | null
  knowledgeName: string | null
  conversationId: string | null
  streaming: boolean
  streamError: ChatStreamError | null
  composerReset: number
  sendQuery: (query: string, sent: SentAttachment[]) => void
  onScopeReady: (id: string, name: string) => void
  title?: string
  bindListScroll: (node: HTMLElement) => void
  showScopePrompt: boolean
  animateLocalIds: Set<string>
  showScrollFab: boolean
  jumpToBottom: () => void
  onScrollFabRef: (el: HTMLElement | null) => void
  onGeneratingRef: (el: HTMLElement | null) => void
  onDotRef: (index: number, el: HTMLElement | null) => void
  spjDraft: SpjDraftSerializable | null
  spjDraftOpener: HTMLElement | null
  onSpjDraftOpen: (draft: SpjDraftSerializable, opener: HTMLButtonElement) => void
  onSpjDraftClose: () => void
  onSpjGenerated: (message: ChatMessage) => void
  homeGreeting?: string
}) {
  let inChatMode =
    authenticated &&
    (messages.length > 0 || Boolean(conversationId))
  let banner = streamError ? chatErrorBannerCopy(streamError) : null
  let showEmptyStage = !inChatMode

  let composer = (
    <ChatShellComposer
      authenticated={authenticated}
      knowledgeId={knowledgeId}
      knowledgeName={knowledgeName}
      conversationId={conversationId}
      streaming={streaming}
      resetGeneration={composerReset}
      onSend={sendQuery}
      onScopeReady={onScopeReady}
      onSpjDraftOpen={onSpjDraftOpen}
    />
  )

  return (
    <div mix={mainStyle}>
      <ShellMainHeader authenticated={authenticated} glassChrome hideTitle={!conversationId} title={title} />
      <div
        mix={[
          chatScrollRegionStyle,
          ref((node) => { if (node) bindListScroll(node as HTMLElement) }),
        ]}
        data-empty={showEmptyStage ? 'true' : 'false'}
        data-lenis-prevent=""
      >
        <div mix={chatColumnStyle}>
          <div
            mix={showEmptyStage ? emptyStageStyle : emptyStageHiddenStyle}
            aria-hidden={showEmptyStage ? undefined : 'true'}
          >
            <div
              mix={showScopePrompt ? emptyStageHiddenStyle : undefined}
              aria-hidden={showScopePrompt ? 'true' : undefined}
            >
              <ChatHero greeting={homeGreeting} />
            </div>
            {showScopePrompt ? (
              <div mix={scopePromptStyle} role="dialog" aria-labelledby="scope-prompt-title">
                <h2 id="scope-prompt-title" mix={scopePromptTitleStyle}>
                  {SHELL_COPY.scopePromptTitle}
                </h2>
                <p mix={scopePromptBodyStyle}>{SHELL_COPY.scopePromptBody}</p>
              </div>
            ) : null}
          </div>
          {banner ? (
            <div mix={shellAlertStyle} role="alert">
              <strong>{banner.title}</strong>
              <div>{banner.body}</div>
            </div>
          ) : null}
          <ul
            mix={
              showEmptyStage
                ? [chatThreadStyle, chatThreadHiddenStyle]
                : chatThreadStyle
            }
            aria-live="polite"
            aria-hidden={showEmptyStage ? 'true' : undefined}
          >
            {messages.map((message, index) => {
              let shouldAnimate = animateLocalIds.has(message.localId)
              if (shouldAnimate) animateLocalIds.delete(message.localId)
              return (
                <ChatMessageBubble
                  key={message.localId}
                  message={message}
                  animateEntrance={shouldAnimate}
                  streaming={streaming && index === messages.length - 1}
                />
              )
            })}
          </ul>
        </div>
        <div
          mix={composerDockStyle}
          data-composer-dock=""
          data-empty={showEmptyStage ? 'true' : 'false'}
        >
          <div mix={chatColumnStyle}>
            <ChatDockControls
              showScrollFab={showScrollFab}
              streaming={streaming}
              empty={showEmptyStage}
              onJumpToBottom={jumpToBottom}
              onScrollFabRef={onScrollFabRef}
              onGeneratingRef={onGeneratingRef}
              onDotRef={onDotRef}
            />
            {composer}
          </div>
        </div>
      </div>
      {renderSpjDraftDialog({ draft: spjDraft, opener: spjDraftOpener, onClose: onSpjDraftClose, onGenerated: onSpjGenerated })}
    </div>
  )
}
