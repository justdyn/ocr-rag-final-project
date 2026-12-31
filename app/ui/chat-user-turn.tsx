/**
 * One user turn: the right-aligned pill with Retry, Edit and Copy revealed on
 * hover or focus, plus an inline editor. Retry and Edit send through `onResend`,
 * which replaces this turn and every reply after it.
 */
import { on, ref, type Handle } from 'remix/component'

import { ChatMessageAttachments } from './chat-message-attachments.tsx'
import { PrimitiveIcon } from './icons.tsx'
import { Button } from './primitives/button.tsx'
import { Textarea } from './primitives/form-controls.tsx'
import { Tooltip } from './primitives/tooltip.tsx'
import { userPillStyle, userRowStyle, userTextStyle } from './styles/chat-shell/message-styles.ts'
import type { ChatMessage } from '../utils/chat-types.ts'
import { entranceUserBubble } from '../utils/motion.ts'

export type ChatUserTurnProps = {
  message: ChatMessage
  animateEntrance?: boolean
  /** Present only when this turn may be resent; omitted while a reply streams. */
  onResend?: (content: string) => void
}

// Same reveal contract as the assistant actions: hidden for fine pointers until
// the turn is hovered or holds focus, always shown on touch.
const revealActions = 'pointer-fine:pointer-events-none pointer-fine:opacity-0 group-hover/user:pointer-events-auto group-hover/user:opacity-100 group-focus-within/user:pointer-events-auto group-focus-within/user:opacity-100 any-pointer-coarse:pointer-events-auto any-pointer-coarse:opacity-100'

export function ChatUserTurn(handle: Handle<ChatUserTurnProps>) {
  let row: HTMLLIElement | undefined
  let editing = false
  let draft = ''
  let copyStatus = ''
  let copyTimer: ReturnType<typeof setTimeout> | undefined
  handle.signal.addEventListener('abort', () => clearTimeout(copyTimer), { once: true })

  async function copyMessage() {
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

  function startEdit() {
    editing = true
    draft = handle.props.message.content
    handle.update()
    handle.queueTask(() => {
      let field = row?.querySelector<HTMLTextAreaElement>('textarea')
      if (!field) return
      field.focus()
      field.setSelectionRange?.(field.value.length, field.value.length)
    })
  }

  function cancelEdit() {
    editing = false
    handle.update()
    handle.queueTask(() => row?.querySelector<HTMLElement>('button[aria-label="Edit message"]')?.focus())
  }

  function sendEdit() {
    let next = draft.trim()
    let onResend = handle.props.onResend
    if (!next || !onResend) return
    editing = false
    handle.update()
    onResend(next)
  }

  return () => {
    let { message, animateEntrance = false, onResend } = handle.props
    let canSend = Boolean(onResend) && draft.trim().length > 0

    return (
      <li className="group/user" mix={[userRowStyle, ref<HTMLLIElement>((node) => { row = node }), animateEntrance ? entranceUserBubble() : undefined]}>
        {message.attachments?.length ? <ChatMessageAttachments attachments={message.attachments} /> : null}
        {editing ? (
          <form data-user-editor="" className="flex w-full flex-col gap-oai-4"
            mix={on<HTMLFormElement, 'submit'>('submit', (event) => { event.preventDefault(); sendEdit() })}>
            <Textarea id={`edit-${message.localId}`} aria-label="Edit message" rows={2} autoGrow value={draft}
              mix={[
                on<HTMLTextAreaElement, 'input'>('input', (event) => {
                  draft = event.currentTarget.value
                  handle.update()
                }),
                on<HTMLTextAreaElement, 'keydown'>('keydown', (event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault()
                    cancelEdit()
                    return
                  }
                  if (event.key !== 'Enter' || event.shiftKey || event.isComposing ||
                    window.matchMedia?.('(pointer: coarse)').matches) return
                  event.preventDefault()
                  event.currentTarget.form?.requestSubmit()
                }),
              ]} />
            <div className="flex flex-wrap items-center justify-end gap-oai-4">
              <p className="me-auto text-oai-web-body-sm text-oai-text-secondary">Replies after this message will be replaced.</p>
              <Button variant="secondary" onClick={cancelEdit}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={!canSend}>Send</Button>
            </div>
          </form>
        ) : message.content ? (
          <div data-user-bubble="" mix={userPillStyle}>
            <p mix={userTextStyle}>{message.content}</p>
          </div>
        ) : null}
        {!editing && message.content ? (
          <div data-user-actions="" className={`flex items-center gap-oai-1 [&>button]:min-h-7 [&>button]:w-7 ${revealActions}`}>
            {onResend ? (
              <Tooltip id={`retry-${message.localId}`} label="Retry" description="Send this message again"
                icon={<PrimitiveIcon name="Retry" size={16} />} onClick={() => onResend(message.content)} />
            ) : null}
            {onResend ? (
              <Tooltip id={`edit-${message.localId}-action`} label="Edit message" description="Edit and send again"
                icon={<PrimitiveIcon name="Pencil" size={16} />} onClick={startEdit} />
            ) : null}
            <Tooltip id={`copy-${message.localId}`} label="Copy message" description="Copy to clipboard"
              icon={<PrimitiveIcon name={copyStatus === 'Copied' ? 'Check' : 'Copy'} size={16} />}
              onClick={copyMessage} />
            <span role="status" className={copyStatus === 'Unable to copy' ? 'text-oai-web-body-sm text-oai-text-secondary' : 'sr-only'}>
              {copyStatus}
            </span>
          </div>
        ) : null}
      </li>
    )
  }
}
