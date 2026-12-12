import { on, type Handle } from 'remix/component'
import { SHELL_COPY } from '../utils/chat-shell-copy.ts'
import { debounce } from '../utils/debounce.ts'
import { conversationLabel } from '../utils/new-chat.ts'
import type { ConversationSummary } from '../utils/chat-types.ts'
import { shellChatHref } from '../utils/chat-shell-urls.ts'
import { Icon } from './icons.tsx'
import { Dialog } from './primitives/dialog.tsx'
import { TextInput } from './primitives/form-controls.tsx'
import { Skeleton } from './primitives/loading.tsx'

export interface ConversationSearchModalProps {
  conversations: ConversationSummary[]
  opener?: HTMLElement | null
  onClose: () => void
}
export function ConversationSearchModal(handle: Handle<ConversationSearchModalProps>) {
  let query = ''
  let pending = false
  let filter = debounce((value: string) => {
    query = value.trim().toLowerCase()
    pending = false
    handle.update()
  }, 200)
  handle.signal.addEventListener('abort', () => filter.cancel(), { once: true })

  function close() {
    filter.cancel()
    handle.props.onClose()
  }

  function navigateResults(event: KeyboardEvent) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    let dialog = (event.target as HTMLElement).closest('dialog')
    let links = Array.from(dialog?.querySelectorAll<HTMLAnchorElement>('a[data-search-result]') ?? [])
    if (pending || !links.length) return
    event.preventDefault()
    let current = links.indexOf(event.target as HTMLAnchorElement)
    let index = event.key === 'ArrowDown' ? (current + 1) % links.length
      : current <= 0 ? links.length - 1 : current - 1
    links[index].focus({ preventScroll: true })
    links[index].scrollIntoView?.({ block: 'nearest' })
  }

  return () => {
    let rows = handle.props.conversations.filter(row => conversationLabel(row).toLowerCase().includes(query))
    return <Dialog id="conversation-search-dialog" title={SHELL_COPY.conversationSearchLabel} layout="search"
      opener={handle.props.opener} onClose={close} initialFocusId="conversation-search">
      <div className="grid min-h-0 grid-rows-[64px_36px_minmax(0,1fr)]" mix={on<HTMLDivElement, 'keydown'>('keydown', navigateResults)}>
        <div className="flex items-center ps-[23px] pe-16">
          <label htmlFor="conversation-search" className="sr-only">{SHELL_COPY.conversationSearchLabel}</label>
          <TextInput id="conversation-search" type="search" name="search" placeholder={SHELL_COPY.conversationSearchPlaceholder}
            className="h-6 min-h-0! rounded-none border-0 px-0! py-0! text-base! font-normal tracking-[-0.32px] placeholder:text-oai-text-tertiary! focus-visible:outline-none focus-visible:ring-0"
            mix={[on('input', event => {
              pending = true
              filter(event.currentTarget.value)
              handle.update()
            })]} />
        </div>
        <p data-search-heading="" className="flex items-center ps-[23px] text-oai-web-body-sm text-oai-text-secondary">{SHELL_COPY.conversations}</p>
        {pending ? <Skeleton label="Searching conversations" /> : null}
        <div data-search-results-scroll="" className={pending ? 'hidden' : 'min-h-0 overflow-y-auto overscroll-contain px-[11px] pb-4 hide-scrollbar'} data-lenis-prevent=""
          aria-label={SHELL_COPY.conversations}>

          <div className="grid content-start">
            {rows.map(row => <a key={row.id} href={shellChatHref(row.id)} data-search-result=""
              title={conversationLabel(row)} className="flex min-h-12 items-center gap-3 rounded-oai-md px-3 text-oai-web-body-sm text-oai-text-primary hover:bg-oai-bg-tertiary focus-visible:outline-2 focus-visible:outline-oai-focus"
              mix={on('click', close)}>
              <span className="grid size-8 shrink-0 place-items-center"><Icon name="Chat" size={20} /></span>
              <span className="truncate">{conversationLabel(row)}</span>
            </a>)}
            {rows.length === 0 ? <p role="status" className="py-oai-8 text-oai-web-body-sm text-oai-text-secondary">{SHELL_COPY.conversationSearchEmpty}</p> : null}
          </div>
        </div>
      </div>
    </Dialog>
  }
}

