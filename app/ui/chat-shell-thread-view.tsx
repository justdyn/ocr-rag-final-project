import { Alert } from './primitives/alert.tsx'
import { on, ref } from 'remix/component'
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
  } from './styles/chat-shell/main-styles.ts'
import { SHELL_COPY } from '../utils/chat-shell-copy.ts'
import { chatErrorBannerCopy } from '../utils/chat-stream-client.ts'
import type { ChatMessage, ChatStreamError } from '../utils/chat-types.ts'
import type { SentAttachment } from '../utils/composer-attachments.ts'
import { reviewerHostStyle } from './styles/chat-shell/main-styles.ts'
import { FileReviewer } from './file-reviewer/panel.tsx'
import { ChatReviewerControls, MinimizeChat } from './file-reviewer/chat-controls.tsx'
import type { FilePreview, PreviewCandidate } from '../utils/file-preview-types.ts'
import { lastLockedIndex } from '../utils/chat-resend.ts'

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
  resendMessage,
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
  reviewerWidth, reviewerMode = 'none', reviewerCandidate, reviewerCandidates = [], reviewerData = null, reviewerError = null, reviewerLoading = false,
  onReviewerMode = () => {}, onReviewerSwitch = () => {}, onReviewerClose = () => {}, reviewerMobile = false,
  onDraftPreviews, onDraftPreviewOpen,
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
  /** Retry or edit a user turn (content is the text to send). */
  resendMessage?: (localId: string, content: string) => void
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
  reviewerWidth?: number
  reviewerMode?: 'none'|'split'|'full'|'full-chat'|'sheet-chat'
  reviewerCandidate?: PreviewCandidate
  reviewerCandidates?: PreviewCandidate[]
  reviewerData?: FilePreview | null
  reviewerError?: string | null
  reviewerLoading?: boolean
  onReviewerMode?: (mode:'none'|'split'|'full'|'full-chat'|'sheet-chat', animate?:boolean)=>void
  onReviewerSwitch?: (id:string)=>void
  onReviewerClose?: (animate?:boolean)=>void
  reviewerMobile?: boolean
  onDraftPreviews?: (list: PreviewCandidate[]) => void
  onDraftPreviewOpen?: (id: string, trigger: HTMLElement) => void
}) {
  let inChatMode =
    authenticated &&
    (messages.length > 0 || Boolean(conversationId))
  let banner = streamError ? chatErrorBannerCopy(streamError) : null
  let showEmptyStage = !inChatMode
  let lockedIndex = lastLockedIndex(messages)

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
      onDraftPreviews={onDraftPreviews}
      onDraftPreviewOpen={onDraftPreviewOpen}
    />
  )

  return (
    <div data-chat-host="" style={reviewerWidth === undefined ? undefined : { '--reviewer-width': `${reviewerWidth}px` }} data-reviewer={reviewerMode} data-reviewer-sheet={reviewerCandidate?.kind === 'xlsx' ? '' : undefined} role={reviewerMode === 'sheet-chat' ? 'dialog' : undefined} aria-modal={reviewerMode === 'sheet-chat' ? 'true' : undefined} aria-labelledby={reviewerMode === 'sheet-chat' ? 'reviewer-chat-title' : undefined} mix={[reviewerHostStyle,
      on<HTMLElement, 'transitionend'>('transitionend', event => {
        if (event.target === event.currentTarget && event.propertyName === 'grid-template-columns') {
          event.currentTarget.removeAttribute('data-reviewer-track-motion')
        }
      }),
      on('keydown',(event)=>{if(reviewerMode!=='sheet-chat')return;let e=event as KeyboardEvent;if(e.key==='Escape'){e.preventDefault();onReviewerMode('full');requestAnimationFrame(()=>document.querySelector<HTMLElement>('[aria-label="Open chat"]')?.focus())}else if(e.key==='Tab'){let dialog=e.currentTarget as HTMLElement,items=[...dialog.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],textarea,input,select,[tabindex]')].filter((item)=>item.tabIndex>=0&&!item.closest('[inert]')&&item.checkVisibility({visibilityProperty:true}));let first=items[0],last=items.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}})]}>
    <ChatReviewerControls mode={reviewerMode} setMode={onReviewerMode} title={title ?? 'Tensho'} mobile={reviewerMobile} fileId={reviewerCandidate?.id ?? ''} conversationId={conversationId ?? ''} renderChat={minimize => (
    <div data-chat-column="" data-reviewer-column={reviewerMode === 'none' ? undefined : reviewerMode} inert={reviewerMode === 'full' ? true : undefined} mix={mainStyle}>
      {reviewerMode === 'sheet-chat' ? <div data-sheet-header="" className="flex h-12 shrink-0 items-center gap-2 px-3">
        <MinimizeChat mobile onClick={minimize} />
        <strong id="reviewer-chat-title" data-sheet-title="" className="min-w-0 flex-1 truncate text-oai-label-sm">{title ?? 'Tensho'}</strong>
      </div> : null}
      <ShellMainHeader authenticated={authenticated} glassChrome hideTitle={!conversationId} title={title} />
      <div
        mix={[
          chatScrollRegionStyle,
          ref((node) => { if (node) bindListScroll(node as HTMLElement) }),
        ]}
        data-empty={showEmptyStage ? 'true' : 'false'}
        data-chat-scroll=""
        data-lenis-prevent=""
        tabIndex={-1}
        role="region"
        aria-label={SHELL_COPY.conversationRegion}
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
            <Alert tone="error" title={banner.title}>{banner.body}</Alert>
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
                  onResend={resendMessage && !streaming && message.role === 'user' && index > lockedIndex
                    ? (content: string) => resendMessage(message.localId, content)
                    : undefined}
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
    </div>
    )} />
    <FileReviewer candidate={reviewerCandidate} candidates={reviewerCandidates} mode={reviewerMode === 'none' ? 'split' : reviewerMode} title={title ?? 'Tensho'} data={reviewerData} error={reviewerError} loading={reviewerLoading} onMode={onReviewerMode} onSwitch={onReviewerSwitch} onClose={onReviewerClose}/>

      {renderSpjDraftDialog({ draft: spjDraft, opener: spjDraftOpener, onClose: onSpjDraftClose, onGenerated: onSpjGenerated })}
    </div>
  )
}
