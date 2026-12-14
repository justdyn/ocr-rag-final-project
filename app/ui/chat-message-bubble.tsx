/**
 * One chat turn — ChatGPT-style conversation layout: right-aligned user pill,
 * flush assistant prose (no card), citations inline on assistant turns.
 */
import type { Handle } from 'remix/component'
import { PrimitiveIcon } from './icons.tsx'
import { Spinner } from './primitives/loading.tsx'
import { Tooltip } from './primitives/tooltip.tsx'

import { ChatMessageAttachments } from './chat-message-attachments.tsx'
import { ChatFileCards } from './chat-file-cards.tsx'
import { ChatCitationReveal } from './chat-citation-reveal.tsx'
import { MarkdownRender, type MarkdownRenderProps } from './markdown-render.tsx'
import { sourceByCitationId } from '../utils/chat-citations.ts'
import type { ChatMessage } from '../utils/chat-types.ts'
import { entranceFast, entranceUserBubble } from '../utils/motion.ts'
import {
  assistantPendingStyle,
  assistantProseStyle,
  assistantRowStyle,
  userPillStyle,
  userRowStyle,
  userTextStyle,
} from './styles/chat-shell/message-styles.ts'

export type ChatMessageBubbleProps = {
  message: ChatMessage
  streaming?: boolean
  /** Animate a newly inserted turn once. */
  animateEntrance?: boolean
}

export function ChatMessageBubble(handle: Handle<ChatMessageBubbleProps>) {
  let sources: ChatMessage['sources'] | undefined
  let renderCitation: MarkdownRenderProps['renderCitation']
  let wasThinking = false
  let copyStatus = ''
  let copyTimer: ReturnType<typeof setTimeout> | undefined
  handle.signal.addEventListener('abort', () => clearTimeout(copyTimer), { once: true })

  async function copyResponse() {
    try {
      await navigator.clipboard.writeText(handle.props.message.content)
      copyStatus = 'Copied'
    } catch {
      copyStatus = 'Unable to copy'
    }
    if (handle.signal.aborted) return
    handle.update()
    clearTimeout(copyTimer)
    copyTimer = setTimeout(() => {
      copyStatus = ''
      handle.update()
    }, 1500)
  }

  return () => {
    let { message, animateEntrance = false, streaming = false } = handle.props

    if (message.role === 'user') {
      return (
        <li mix={[userRowStyle, animateEntrance ? entranceUserBubble() : undefined]}>
          {message.attachments?.length ? <ChatMessageAttachments attachments={message.attachments} /> : null}
          {message.content ? (
            <div data-user-bubble="" mix={userPillStyle}>
              <p mix={userTextStyle}>{message.content}</p>
            </div>
          ) : null}
        </li>
      )
    }

    if (sources !== message.sources) {
      sources = message.sources
      renderCitation = (id, key) => (
        <ChatCitationReveal key={key} citationId={id} source={sourceByCitationId(sources!, id)} />
      )
    }
    let waiting = streaming && message.waitingForAttachments
    let showThinking = streaming && !message.content && !waiting
    let reveal = wasThinking && Boolean(message.content)
    wasThinking = showThinking

    return (
      <li className="group/assistant min-w-0" mix={[assistantRowStyle, animateEntrance ? entranceFast() : undefined]}>
        <div className="assistant-response-content" mix={assistantProseStyle} aria-busy={streaming ? 'true' : undefined}>
          {message.content ? (
            <div className="assistant-response" mix={reveal ? entranceFast() : undefined}>
              <MarkdownRender content={message.content} keyPrefix={message.localId} renderCitation={renderCitation} streaming={streaming} />
            </div>
          ) : waiting ? (
            <span mix={assistantPendingStyle}>Processing attachments…</span>
          ) : showThinking ? (
            <span mix={assistantPendingStyle}><Spinner decorative />{sources.length ? 'Analyzing sources…' : 'Thinking…'}</span>
          ) : null}
          {message.incomplete ? (
            <span className="sr-only"> (response incomplete)</span>
          ) : null}
          {sources.length && !streaming ? (
            <ul aria-label="Sources" className="mb-oai-4 flex list-none flex-wrap items-start gap-oai-4 p-0">
              {sources.map(source => <li key={source.id} className="min-w-0 max-w-full">
                <ChatCitationReveal citationId={source.id} source={source} showFilename />
              </li>)}
            </ul>
          ) : null}
          {message.spj_output ? <ChatFileCards output={message.spj_output} /> : null}
        </div>
        <span role="status" className="sr-only">{waiting ? 'Processing attachments…' : ''}</span>
        {message.content && !streaming ? (
          <div className="assistant-response-actions pointer-fine:pointer-events-none pointer-fine:opacity-0 group-hover/assistant:pointer-events-auto group-hover/assistant:opacity-100 group-focus-within/assistant:pointer-events-auto group-focus-within/assistant:opacity-100 any-pointer-coarse:pointer-events-auto any-pointer-coarse:opacity-100">
            <Tooltip id={`copy-${message.localId}`} label="Copy response" description="Copy to clipboard"
              icon={<PrimitiveIcon name={copyStatus === 'Copied' ? 'Check' : 'Copy'} size={18} />}
              onClick={copyResponse} />
            <span role="status" className={copyStatus === 'Unable to copy' ? 'text-oai-web-body-sm text-oai-text-secondary' : 'sr-only'}>
              {copyStatus}
            </span>
          </div>
        ) : null}
      </li>
    )
  }
}
