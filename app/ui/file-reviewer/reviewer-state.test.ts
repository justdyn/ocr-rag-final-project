import assert from 'node:assert/strict'
import { it } from 'node:test'
import { parseHTML } from 'linkedom'
import type { ChatMessage } from '../../utils/chat-types.ts'
import type { PreviewCandidate } from '../../utils/file-preview-types.ts'

let dom = parseHTML('<!doctype html><html><body><div data-chat-host=""><section aria-label="Message composer"><button aria-label="Attach" disabled></button><button aria-label="Attach"></button><textarea aria-label="Message"></textarea><textarea aria-hidden="true"></textarea></section><aside data-file-reviewer="" tabindex="-1"></aside></div></body></html>')
let entries: string[] = []
let location = { href: 'http://localhost/chat/c1?preview=sent&view=split' }
let navigate = (kind: string) => (_state: unknown, _title: string, url: string) => {
  entries.push(`${kind} ${url}`)
  location.href = new URL(url, location.href).href
}
let reduced = true
let win = Object.assign(new EventTarget(), {
  location, innerWidth: 1440, matchMedia: (query: string) => ({ matches: reduced || !query.includes('reduced-motion'), addEventListener() {} }),
  history: { pushState: navigate('push'), replaceState: navigate('replace') },
})
Object.assign(globalThis, {
  window: win, document: dom.document, HTMLElement: dom.HTMLElement, Element: dom.Element, NodeList: dom.NodeList, SVGElement: dom.SVGElement,
  getComputedStyle: () => ({ transform: 'none', opacity: '1', getPropertyValue: () => '20ms' }),
  requestAnimationFrame: (run: FrameRequestCallback) => setTimeout(() => run(performance.now()), 4),
})
let { createReviewerState } = await import('./reviewer-state.ts')

let focused: string[] = []
let preventScroll: unknown[] = []
let frame = () => new Promise((resolve) => setTimeout(resolve, 20))
// Browsers ignore focus() on a disabled control.
dom.HTMLElement.prototype.focus = function (options?: FocusOptions) {
  if (this.hasAttribute('disabled')) return
  focused.push(this.getAttribute('aria-label') ?? this.localName)
  preventScroll.push(options?.preventScroll)
}
let draft = (fileId: string | null): PreviewCandidate =>
  ({ id: 'draft:a', filename: 'nota.jpeg', kind: 'image', src: 'blob:a', draft: { fileId } })
let message = (fileId: string): ChatMessage => ({
  localId: fileId, role: 'user', content: '', sources: [],
  attachments: [{ file_id: fileId, filename: `${fileId}.png`, content_type: null, extraction_method: null, ocr_confidence: null, text_excerpt: null }],
})

it('previews a draft without a URL, hands over on Send, and closes when the draft is removed', async (t) => {
  let abort = new AbortController()
  t.after(() => abort.abort())
  let messages = [message('sent')]
  let handle = { signal: abort.signal, update: () => {}, queueTask: (task: () => void) => task() }
  let state = createReviewerState(handle as unknown as Parameters<typeof createReviewerState>[0], () => messages, () => 'c1')
  assert.equal(state.props.reviewerCandidate?.id, 'sent')

  let thumb = dom.document.createElement('button')
  state.props.onDraftPreviews([draft(null)])
  assert.deepEqual(state.props.reviewerCandidates.map((item) => item.id), ['sent', 'draft:a'])
  state.props.onDraftPreviewOpen('draft:a', thumb)
  assert.equal(state.props.reviewerCandidate?.src, 'blob:a')
  assert.deepEqual(entries, ['replace /chat/c1'])

  // The composer empties the strip, then the panel appends the message in the same turn.
  state.props.onDraftPreviews([draft('f1')])
  state.props.onDraftPreviews([])
  messages = [...messages, message('f1')]
  await Promise.resolve()
  assert.equal(state.props.reviewerCandidate?.id, 'f1')
  assert.equal(state.props.reviewerMode, 'split')

  state.props.onDraftPreviews([draft('f2')])
  state.props.onDraftPreviewOpen('draft:a', thumb)
  focused = []
  state.props.onDraftPreviews([])
  await Promise.resolve()
  assert.equal(state.props.reviewerMode, 'none')
  await frame()
  assert.deepEqual(focused, ['Message'])
  assert.equal(preventScroll.at(-1), true)
  assert.deepEqual(entries, ['replace /chat/c1'])
})

it('keeps a removed draft rendered until its close slide ends, then focuses an enabled composer control', async (t) => {
  let abort = new AbortController()
  let textarea = dom.document.querySelector('textarea')!
  textarea.setAttribute('disabled', '')
  t.after(() => { abort.abort(); reduced = true; textarea.removeAttribute('disabled') })
  let handle = { signal: abort.signal, update: () => {}, queueTask: (task: () => void) => task() }
  let state = createReviewerState(handle as unknown as Parameters<typeof createReviewerState>[0], () => [message('sent')], () => 'c1')
  state.props.onDraftPreviews([draft('f2')])
  state.props.onDraftPreviewOpen('draft:a', dom.document.createElement('button'))
  reduced = false
  focused = []
  state.props.onDraftPreviews([])
  await Promise.resolve()
  assert.equal(state.props.reviewerMode, 'split')
  assert.equal(state.props.reviewerCandidate?.src, 'blob:a')
  assert.deepEqual(state.props.reviewerCandidates.map((item) => item.id), ['sent'])
  let mode = (): string => state.props.reviewerMode
  for (let i = 0; i < 200 && mode() !== 'none'; i++) await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(state.props.reviewerMode, 'none')
  assert.equal(state.props.reviewerCandidate, undefined)
  await frame()
  assert.deepEqual(focused, ['Attach'])
  assert.equal(preventScroll.at(-1), true)
})

it('returns focus without scrolling: visible opener, else a message control in view, else the region', async (t) => {
  let abort = new AbortController()
  let region = dom.document.createElement('div')
  region.setAttribute('data-chat-scroll', ''); region.setAttribute('aria-label', 'Conversation')
  region.getBoundingClientRect = () => ({ top: 0, bottom: 900 }) as DOMRect
  let opener = dom.document.createElement('button')
  opener.setAttribute('aria-label', 'Open file')
  let top = 0
  opener.getBoundingClientRect = () => ({ top, bottom: top + 40 }) as DOMRect
  region.append(opener)
  region.insertAdjacentHTML('beforeend', '<ul aria-live="polite"><li><button aria-label="Copy response"></button></li></ul>')
  let copy = region.querySelector<HTMLElement>('li button')!
  let copyTop = 200
  copy.getBoundingClientRect = () => ({ top: copyTop, bottom: copyTop + 30 }) as DOMRect
  copy.checkVisibility = () => true
  dom.document.querySelector('[data-chat-host]')!.append(region)
  t.after(() => { abort.abort(); region.remove() })
  let tasks: (() => void)[] = []
  let handle = { signal: abort.signal, update: () => {}, queueTask: (task: () => void) => tasks.push(task) }
  let flush = () => { for (let task of tasks.splice(0)) task() }
  let state = createReviewerState(handle as unknown as Parameters<typeof createReviewerState>[0], () => [message('sent')], () => 'c1')
  flush()
  let closeWithOpenerAt = async (before: number, restored: number) => {
    top = before
    state.props.onDraftPreviewOpen('sent', opener); flush()
    focused = []; preventScroll = []
    state.props.onReviewerClose(false)
    // The page restore is queued by the render, after the focus task.
    tasks.push(() => { top = restored })
    flush()
    assert.deepEqual(focused, [], 'the choice waits for the frame after the restore')
    await frame()
    return { focused, preventScroll }
  }
  assert.deepEqual(await closeWithOpenerAt(-500, 300), { focused: ['Open file'], preventScroll: [true] })
  assert.deepEqual(await closeWithOpenerAt(300, -500), { focused: ['Copy response'], preventScroll: [true] })
  copyTop = -900
  assert.deepEqual(await closeWithOpenerAt(300, -500), { focused: ['Conversation'], preventScroll: [true] })
  opener.remove()
  assert.deepEqual(await closeWithOpenerAt(300, 300), { focused: ['Message'], preventScroll: [true] })
})

it('remembers full view across reviewer openings and reloads, and a ?view= link still wins', async (t) => {
  let saved = new Map<string, string>()
  let localStorage = { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value) }, removeItem: (key: string) => { saved.delete(key) } }
  Object.assign(win, { localStorage })
  let aborts: AbortController[] = []
  t.after(() => { for (let abort of aborts) abort.abort(); Reflect.deleteProperty(win, 'localStorage'); location.href = 'http://localhost/chat/c1?preview=sent&view=split' })
  let create = (tasks?: (() => void)[]) => {
    let abort = new AbortController(); aborts.push(abort)
    let handle = { signal: abort.signal, update: () => {}, queueTask: (task: () => void) => tasks ? tasks.push(task) : task() }
    return createReviewerState(handle as unknown as Parameters<typeof createReviewerState>[0], () => [message('sent')], () => 'c1')
  }

  location.href = 'http://localhost/chat/c1'
  let state = create()
  state.props.onDraftPreviewOpen('sent')
  assert.equal(state.props.reviewerMode, 'split')
  state.props.onReviewerMode('full')
  assert.equal(saved.get('tensho:reviewer-view'), 'full')
  state.props.onReviewerClose(false)
  state.props.onDraftPreviewOpen('sent')
  assert.equal(state.props.reviewerMode, 'full', 'the next opening starts in the last chosen view')
  // Minimizing the chat card is not a split/full choice.
  state.props.onReviewerMode('full-chat')
  state.props.onReviewerMode('full')
  assert.equal(saved.get('tensho:reviewer-view'), 'full')

  // Reload with ?preview and no ?view: storage is read in the post-render task, not during setup.
  location.href = 'http://localhost/chat/c1?preview=sent'
  let tasks: (() => void)[] = []
  let reloaded = create(tasks)
  assert.equal(reloaded.props.reviewerMode, 'none', 'the hydrating render matches the server, which has no reviewer')
  for (let task of tasks.splice(0)) task()
  assert.equal(reloaded.props.reviewerMode, 'full')

  location.href = 'http://localhost/chat/c1?preview=sent&view=split'
  let linked = create()
  assert.equal(linked.props.reviewerMode, 'split')
  assert.equal(saved.get('tensho:reviewer-view'), 'full', 'following a link does not overwrite the saved choice')
})
