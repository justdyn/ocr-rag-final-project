/**
 * Sidebar inline rename: field semantics, list order, failed saves, keyboard and double-click.
 */
import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import { parseHTML } from 'linkedom'

let dom = parseHTML('<!doctype html><html><body></body></html>')
let globals = globalThis as Record<string, unknown>
for (let key of ['document', 'window', 'HTMLElement', 'Element', 'Node', 'NodeList', 'Text', 'Comment',
  'DocumentFragment', 'CharacterData', 'CSSStyleDeclaration', 'MutationObserver', 'customElements', 'CustomEvent']) {
  let value = (dom as unknown as Record<string, unknown>)[key]
  if (value !== undefined) globals[key] = value
}
globals.getComputedStyle = () => ({ getPropertyValue: () => '' })
globals.requestAnimationFrame ??= (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0)
globals.cancelAnimationFrame ??= (frame: number) => clearTimeout(frame)
let css = ''
globals.CSSStyleSheet = class { cssRules: unknown[] = []; insertRule(rule: string) { css += rule; return 0 } deleteRule() {} }
;(dom.document as unknown as { adoptedStyleSheets: unknown[] }).adoptedStyleSheets = []
let focused: HTMLElement | null = null
let proto = dom.window.HTMLElement.prototype as unknown as Record<string, unknown>
let matches = proto.matches as (this: Element, selector: string) => boolean
Object.assign(proto, {
  matches(this: Element, selector: string) { return selector !== ':popover-open' && matches.call(this, selector) },
  // linkedom tracks neither focus nor selection.
  focus(this: HTMLElement) { focused = this },
  setSelectionRange() {},
})
// linkedom cannot dispatch the native events the sidebar fires on resize.
let dispatch = window.dispatchEvent.bind(window)
window.dispatchEvent = (event: Event) => dispatch((event as object) instanceof dom.window.Event ? event : new dom.window.Event(event.type))
let narrow = false
window.matchMedia = (media) => Object.assign(new EventTarget(), {
  media, matches: narrow, onchange: null, addListener() {}, removeListener() {},
}) as unknown as MediaQueryList
Object.defineProperty(window, 'location', { value: new URL('http://test/chat/a'), configurable: true })

let { render } = await import('remix/component/test')
let { ChatSidebar } = await import('./chat-sidebar.tsx')
let { SIDEBAR_OPEN_EVENT } = await import('../utils/chat-shell-sidebar.ts')

let chats = ['a', 'b', 'c'].map((id, index) => ({ id, title: `Chat ${id}`, created_at: 9 - index, updated_at: 9 - index }))
type View = ReturnType<typeof render>

let field = (view: View) => view.$('[data-editing] input') as HTMLInputElement | null
let link = (view: View, id: string) => view.$(`[data-sidebar-item][href="/chat/${id}"]`) as HTMLAnchorElement
let titles = (view: View) => [...view.container.querySelectorAll('[data-sidebar-item][href^="/chat/"]')]
  .map((node) => node.getAttribute('aria-label'))

async function fire(view: View, target: EventTarget, type: string, init: Record<string, unknown> = {}) {
  let event = new dom.window.Event(type, { bubbles: true, cancelable: true })
  for (let [key, value] of Object.entries(init)) Object.defineProperty(event, key, { value })
  await view.act(() => { target.dispatchEvent(event) })
  return event
}

async function settle(view: View) {
  for (let i = 0; i < 5; i++) await new Promise<void>((resolve) => setImmediate(resolve))
  await view.act(() => {})
}

async function startRename(view: View, id: string) {
  let item = view.$(`#conversation-menu-${id} [role="menuitem"]`) as HTMLElement
  await view.act(() => item.click())
  let input = field(view)
  assert.ok(input)
  assert.equal(focused === input, true)
  return input
}

async function type(view: View, input: HTMLInputElement, value: string) {
  input.value = value
  await fire(view, input, 'input')
}

describe('chat sidebar rename', () => {
  beforeEach(() => { narrow = false; focused = null })

  function mount(t: { after(fn: () => void): void }) {
    let view = render(<ChatSidebar authenticated initialOpen activeConversationId="a" conversations={chats} />)
    t.after(view.cleanup)
    return view
  }

  it('hides the label and actions, and names and describes the field', async (t) => {
    let view = mount(t)
    let input = await startRename(view, 'b')
    let row = input.closest('[data-editing="true"]')!
    assert.ok(row.querySelector('[data-sidebar-label]'))
    assert.match(css, /\[data-editing\] \[data-sidebar-label\]\s*\{\s*visibility:\s*hidden/)
    assert.match(row.querySelector('#conversation-menu-b-trigger')!.parentElement!.className, /group-data-editing\/row:invisible/)
    assert.equal(link(view, 'b').getAttribute('aria-hidden'), 'true')
    assert.equal(link(view, 'b').getAttribute('tabindex'), '-1')
    assert.equal(input.getAttribute('aria-label'), 'Rename chat "Chat b"')
    assert.equal(input.getAttribute('aria-describedby'), 'rename-hint-b')
    assert.equal(view.$('#rename-hint-b')?.textContent, 'Enter to save, Escape to cancel')
  })

  it('Enter saves in place and focuses the row link', async (t) => {
    let requests: unknown[] = []
    globals.fetch = async (url: string, init: RequestInit) => {
      requests.push([url, init.method, init.body])
      return new Response('{}', { status: 200 })
    }
    let view = mount(t)
    let input = await startRename(view, 'c')
    await type(view, input, 'Renamed')
    let event = await fire(view, input, 'keydown', { key: 'Enter' })
    assert.ok(event.defaultPrevented)
    assert.deepEqual(titles(view), ['Chat a', 'Chat b', 'Renamed'])
    assert.equal(field(view), null)
    assert.equal(focused === link(view, 'c'), true)
    await settle(view)
    assert.deepEqual(requests, [['/chat/c', 'PATCH', '{"title":"Renamed"}']])
    assert.deepEqual(titles(view), ['Chat a', 'Chat b', 'Renamed'])
  })

  it('Escape cancels, focuses the row link and leaves the drawer open', async (t) => {
    narrow = true
    let view = mount(t)
    await settle(view)
    await view.act(() => { window.dispatchEvent(new dom.window.Event(SIDEBAR_OPEN_EVENT)) })
    let drawer = () => view.$('[data-sidebar-track]')!.getAttribute('data-drawer-open')
    assert.equal(drawer(), 'true')
    let input = await startRename(view, 'b')
    let reachedDocument = false
    let onKeydown = () => { reachedDocument = true }
    document.addEventListener('keydown', onKeydown)
    t.after(() => document.removeEventListener('keydown', onKeydown))
    let event = await fire(view, input, 'keydown', { key: 'Escape' })
    assert.ok(event.defaultPrevented)
    assert.equal(reachedDocument, false)
    assert.equal(field(view), null)
    assert.equal(focused === link(view, 'b'), true)
    assert.equal(drawer(), 'true')
  })

  for (let [name, answer] of [
    ['a 500', () => new Response(null, { status: 500 })],
    ['a network error', () => { throw new TypeError('offline') }],
    ['a redirect to login', () => Object.defineProperty(new Response('login'), 'redirected', { value: true })],
  ] as const) {
    it(`reopens the field with the typed value after ${name}`, async (t) => {
      globals.fetch = async () => answer()
      let view = mount(t)
      let input = await startRename(view, 'c')
      await type(view, input, 'Typed name')
      await fire(view, input, 'keydown', { key: 'Enter' })
      await settle(view)
      assert.deepEqual(titles(view), ['Chat a', 'Chat b', 'Chat c'])
      let reopened = field(view)!
      assert.equal(reopened.getAttribute('defaultvalue'), 'Typed name')
      assert.equal(focused === reopened, true)
      let alert = view.$('[role="alert"]')!
      assert.equal(alert.textContent, "Couldn't rename this chat. Try again.")
      assert.ok(reopened.getAttribute('aria-describedby')!.split(' ').includes(alert.id))
      await type(view, reopened, 'Typed name 2')
      assert.equal(view.$('[role="alert"]'), null)
    })
  }

  it('removes the row after a 404', async (t) => {
    globals.fetch = async () => new Response(null, { status: 404 })
    let view = mount(t)
    let input = await startRename(view, 'b')
    await type(view, input, 'Gone')
    await fire(view, input, 'keydown', { key: 'Enter' })
    await settle(view)
    assert.deepEqual(titles(view), ['Chat a', 'Chat c'])
  })

  it('double-click renames only the open chat, and never navigates twice', async (t) => {
    let view = mount(t)
    let doubleClick = async (id: string) => {
      let first = await fire(view, link(view, id), 'click', { detail: 1 })
      let second = await fire(view, link(view, id), 'click', { detail: 2 })
      await fire(view, link(view, id), 'dblclick', { detail: 2 })
      return [first.defaultPrevented, second.defaultPrevented]
    }
    assert.deepEqual(await doubleClick('b'), [false, true])
    assert.equal(field(view), null)
    assert.deepEqual(await doubleClick('a'), [true, true])
    assert.equal(field(view)?.getAttribute('aria-label'), 'Rename chat "Chat a"')
  })

  it('a click on the open chat closes the drawer without navigating, and does nothing on desktop', async (t) => {
    let desktop = mount(t)
    await settle(desktop)
    let html = desktop.container.innerHTML
    assert.equal((await fire(desktop, link(desktop, 'a'), 'click', { detail: 1 })).defaultPrevented, true)
    assert.equal(desktop.container.innerHTML, html)
    assert.equal(focused, null)
    desktop.cleanup()

    narrow = true
    let opener = document.createElement('button')
    Object.defineProperty(document, 'activeElement', { value: opener, configurable: true })
    t.after(() => { Reflect.deleteProperty(document, 'activeElement') })
    let mobile = mount(t)
    await settle(mobile)
    await mobile.act(() => { window.dispatchEvent(new dom.window.Event(SIDEBAR_OPEN_EVENT)) })
    let drawer = () => mobile.$('[data-sidebar-track]')!.getAttribute('data-drawer-open')
    assert.equal(drawer(), 'true')
    assert.equal((await fire(mobile, link(mobile, 'a'), 'click', { detail: 1 })).defaultPrevented, true)
    assert.equal(drawer(), 'false')
    assert.equal(focused === opener, true)
  })

  it('still follows the open chat row with a modifier key or from another page', async (t) => {
    let view = mount(t)
    assert.equal((await fire(view, link(view, 'a'), 'click', { detail: 1, ctrlKey: true })).defaultPrevented, false)
    window.location.pathname = '/chat/a/spj'
    t.after(() => { window.location.pathname = '/chat/a' })
    assert.equal((await fire(view, link(view, 'a'), 'click', { detail: 1 })).defaultPrevented, false)
  })

  it('shows the counter from 180 characters', async (t) => {
    let view = mount(t)
    let input = await startRename(view, 'b')
    let counter = () => view.$('[data-editing] [aria-live="polite"]')!.textContent!.trim()
    await type(view, input, 'x'.repeat(179))
    assert.equal(counter(), '')
    await type(view, input, 'x'.repeat(180))
    assert.equal(counter(), '180/200')
    assert.equal(input.getAttribute('data-counting'), 'true')
    assert.equal(input.getAttribute('maxlength'), '200')
  })
})
