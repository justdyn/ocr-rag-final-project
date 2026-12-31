/**
 * Sidebar "Delete" flow: confirm dialog, DELETE request, row removal or kept row on failure.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseHTML } from 'linkedom'

let dom = parseHTML('<!doctype html><html><body></body></html>')
let globals = globalThis as Record<string, unknown>
for (let key of ['document', 'window', 'HTMLElement', 'Element', 'Node', 'NodeList', 'Text', 'Comment',
  'DocumentFragment', 'CharacterData', 'CSSStyleDeclaration', 'MutationObserver', 'customElements',
  'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  let value = (dom as unknown as Record<string, unknown>)[key]
  if (value !== undefined) globals[key] = value
}
globals.getComputedStyle ??= () => ({ getPropertyValue: () => '' })
globals.requestAnimationFrame ??= (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0)
globals.cancelAnimationFrame ??= (frame: number) => clearTimeout(frame)
globals.CSSStyleSheet = class { cssRules: unknown[] = []; insertRule() { return 0 } deleteRule() {} }
;(dom.document as unknown as { adoptedStyleSheets: unknown[] }).adoptedStyleSheets = []
let proto = dom.window.HTMLElement.prototype as unknown as Record<string, unknown>
let matches = proto.matches as (this: Element, selector: string) => boolean
Object.assign(proto, {
  showModal(this: HTMLElement) { this.setAttribute('open', '') },
  close(this: HTMLElement) { this.removeAttribute('open') },
  // linkedom has no popover API; mirror it with a data attribute.
  showPopover(this: HTMLElement) { this.setAttribute('data-popover-open', '') },
  hidePopover(this: HTMLElement) { this.removeAttribute('data-popover-open') },
  matches(this: Element, selector: string) {
    return selector === ':popover-open' ? this.hasAttribute('data-popover-open') : matches.call(this, selector)
  },
})
window.matchMedia = (media) => Object.assign(new EventTarget(), {
  media, matches: false, onchange: null, addListener() {}, removeListener() {},
}) as unknown as MediaQueryList

let { render } = await import('remix/component/test')
let { ChatSidebar } = await import('./chat-sidebar.tsx')
let { menuMotionRef } = await import('../utils/motion.ts')
// linkedom has no Web Animations; finish menu motion at once.
menuMotionRef.current = () => ({ stop() {}, cancel() {}, then: (onFinish) => onFinish() })

let chats = [
  { id: 'a', title: 'Trip receipts', created_at: 2, updated_at: 2 },
  { id: 'b', title: 'Budget notes', created_at: 1, updated_at: 1 },
]

async function flush() { for (let i = 0; i < 5; i++) await new Promise<void>((r) => setImmediate(r)) }

async function openDelete(view: ReturnType<typeof render>, id: string, title: string) {
  await view.act(() => view.$(`button[aria-label="Actions for ${title}"]`)!.click())
  let items = [...view.container.querySelectorAll<HTMLElement>(`#conversation-menu-${id} [role="menuitem"]`)]
  assert.deepEqual(items.map((node) => node.textContent?.trim()), ['Rename', 'Delete'])
  assert.ok(items.every((node) => node.querySelector('svg path[d]')))
  assert.deepEqual(items.map((node) => node.getAttribute('data-destructive')), [null, 'true'])
  let dividers = items[1]!.parentElement!.querySelectorAll('hr')
  assert.equal(dividers.length, 1)
  assert.equal(dividers[0]!.nextElementSibling, items[1])
  let item = items[1]
  await view.act(() => item!.click())
  let dialog = view.$('dialog[aria-label="Delete chat?"]')
  assert.ok(dialog?.hasAttribute('open'))
  return dialog!
}

function button(dialog: HTMLElement, label: string) {
  return [...dialog.querySelectorAll<HTMLButtonElement>('button')].find((node) => node.textContent?.trim() === label)!
}

function rowTitles(view: ReturnType<typeof render>) {
  return [...view.container.querySelectorAll('[data-sidebar-item][href^="/chat/"]')].map((node) => node.getAttribute('aria-label'))
}

describe('chat sidebar delete', () => {
  it('shows the delete copy and keeps the row when cancelled', async (t) => {
    let calls = 0
    globals.fetch = async () => { calls++; return new Response(null, { status: 204 }) }
    let view = render(<ChatSidebar authenticated initialOpen conversations={chats} />)
    t.after(view.cleanup)

    let dialog = await openDelete(view, 'b', 'Budget notes')
    assert.equal(dialog.querySelector('#spj-confirm-description')?.textContent,
      '"Budget notes" and its messages, SPJ draft and generated files will be permanently deleted. Uploaded files stay in the Library.')
    assert.ok(button(dialog, 'Cancel'))
    await view.act(() => {
      dialog.dispatchEvent(new dom.window.Event('cancel', { cancelable: true }))
    })
    assert.equal(view.$('dialog[aria-label="Delete chat?"]'), null)
    assert.equal(calls, 0)
    assert.deepEqual(rowTitles(view), ['Trip receipts', 'Budget notes'])
  })

  for (let status of [204, 404]) {
    it(`removes the row after DELETE answers ${status}`, async (t) => {
      let requests: { url: string; method?: string }[] = []
      globals.fetch = async (url: string, init?: RequestInit) => {
        requests.push({ url, method: init?.method })
        return new Response(null, { status })
      }
      let view = render(<ChatSidebar authenticated initialOpen conversations={chats} />)
      t.after(view.cleanup)

      let dialog = await openDelete(view, 'b', 'Budget notes')
      await view.act(() => button(dialog, 'Delete').click())
      await flush()
      await view.act(() => {})
      assert.deepEqual(requests, [{ url: '/chat/b', method: 'DELETE' }])
      assert.equal(view.$('dialog[aria-label="Delete chat?"]'), null)
      assert.deepEqual(rowTitles(view), ['Trip receipts'])
    })
  }

  it('keeps the row and shows an error when DELETE fails', async (t) => {
    let release!: () => void
    globals.fetch = () => new Promise<Response>((resolve) => {
      release = () => resolve(new Response(null, { status: 500 }))
    })
    let view = render(<ChatSidebar authenticated initialOpen conversations={chats} />)
    t.after(view.cleanup)

    let dialog = await openDelete(view, 'a', 'Trip receipts')
    await view.act(() => button(dialog, 'Delete').click())
    await view.act(() => {})
    assert.equal(button(dialog, 'Delete').getAttribute('aria-busy'), 'true')
    release()
    await flush()
    await view.act(() => {})
    assert.ok(dialog.hasAttribute('open'))
    assert.match(dialog.textContent ?? '', /Could not delete the chat/)
    assert.deepEqual(rowTitles(view), ['Trip receipts', 'Budget notes'])
  })
})
