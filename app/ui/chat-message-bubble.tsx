/**
 * One chat turn — ChatGPT-style conversation layout: right-aligned user pill,
 * flush assistant prose (no card), citations inline on assistant turns.
 */
import { on, type Handle } from 'remix/component'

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

  return () => {
    let { message, animateEntrance = false, streaming = false } = handle.props

    if (message.role === 'user') {
      return (
        <li mix={userRowStyle}>
          <div mix={[userPillStyle, animateEntrance ? entranceUserBubble() : undefined]}>
            {message.attachments?.length ? (
              <ChatMessageAttachments attachments={message.attachments} />
            ) : null}
            <p mix={userTextStyle}>{message.content}</p>
          </div>
        </li>
      )
    }

    if (sources !== message.sources) {
      sources = message.sources
      renderCitation = (id, key) => (
        <ChatCitationReveal key={key} citationId={id} source={sourceByCitationId(sources!, id)} />
      )
    }
    let showThinking = streaming && !message.content
    let reveal = wasThinking && Boolean(message.content)
    wasThinking = showThinking

    return (
      <li mix={[assistantRowStyle, animateEntrance ? entranceFast() : undefined]}>
        <div mix={assistantProseStyle} aria-busy={streaming ? 'true' : undefined}>
          {message.content ? (
            <div className="assistant-response" mix={reveal ? entranceFast() : undefined}>
              <MarkdownRender content={message.content} keyPrefix={message.localId} renderCitation={renderCitation} />
            </div>
          ) : showThinking ? (
            <span mix={assistantPendingStyle}>Thinking…</span>
          ) : null}
          {message.incomplete ? (
            <span className="sr-only"> (response incomplete)</span>
          ) : null}
          {message.spj_output ? <ChatFileCards output={message.spj_output} /> : null}
        </div>
        <div className="assistant-response-actions">
          {message.content && !streaming ? (
            <button type="button" className="rounded-md px-2 py-1.5 text-sm text-subtle hover:bg-surface-muted focus-visible:outline-2"
              mix={on('click', async () => {
                try {
                  await navigator.clipboard.writeText(message.content)
                  copyStatus = 'Copied'
                } catch {
                  copyStatus = 'Unable to copy'
                }
                handle.update()
              })}
            >
              Copy response
            </button>
          ) : null}
          <span role="status" className="text-sm text-subtle">{copyStatus}</span>
        </div>
      </li>
    )
  }
}
