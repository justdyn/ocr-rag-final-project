/**
 * Conversation search modal component test (node:test + remix/component/test + linkedom).
 * Verifies: empty query shows all rows, case-insensitive title filter, debounce cancel
 * on close drops stale ticks, dialog chrome, and mobile inset CSS.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseHTML } from 'linkedom'

// --- DOM shim (must run before any remix/component import) -------------------------
let dom = parseHTML('<!doctype html><html><body></body></html>')
let globals = globalThis as Record<string, unknown>
for (let key of [
  'document',
  'window',
  'HTMLElement',
  'Element',
  'Node',
  'NodeList',
  'Text',
  'Comment',
  'DocumentFragment',
  'CharacterData',
  'CSSStyleDeclaration',
  'MutationObserver',
  'customElements',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
]) {
  let value = (dom as unknown as Record<string, unknown>)[key]
  if (value !== undefined) globals[key] = value
}

// prefersReducedMotion guards every animate() call — reduced = instant, node-safe.
;(globals.window as unknown as { matchMedia: () => { matches: boolean } }).matchMedia = () => ({
  matches: true,
})

Object.defineProperties(dom.HTMLElement.prototype, {
  open: { configurable: true, get(this: HTMLElement) { return this.hasAttribute('open') } },
  showModal: { configurable: true, value(this: HTMLElement) { this.setAttribute('open', '') } },
  close: { configurable: true, value(this: HTMLElement) {
    this.removeAttribute('open')
    this.dispatchEvent(new dom.Event('close'))
  } },
})

class FakeCSSStyleSheet {
  cssRules: { cssText: string }[] = []
  insertRule(rule: string, index = 0): number {
    this.cssRules.splice(index, 0, { cssText: rule })
    return index
  }
  deleteRule(index: number): void {
    this.cssRules.splice(index, 1)
  }
}
globals.CSSStyleSheet = FakeCSSStyleSheet
;(dom.document as unknown as { adoptedStyleSheets: unknown[] }).adoptedStyleSheets = []

// --- dynamic imports after the shim -----------------------------------------
let { render } = await import('remix/component/test')
let { ConversationSearchModal } = await import('./conversation-search-modal.tsx')

const CONVERSATIONS = [
  { id: 'c1', title: 'Vendor invoice draft', created_at: 0, updated_at: 0 },
  { id: 'c2', title: 'SPJ accountability letters', created_at: 0, updated_at: 0 },
  { id: 'c3', title: null, created_at: 0, updated_at: 0 },
]

function makeProps(overrides: Partial<{ conversations: typeof CONVERSATIONS }> = {}) {
  return {
    conversations: CONVERSATIONS,
    onClose: () => {},
    ...overrides,
  }
}

function rowTitles(root: Element): string[] {
  return [...root.querySelectorAll('a')].map((a) => (a.textContent ?? '').trim())
}

describe('conversation-search-modal component', () => {
  it('gives the native search field a persistent accessible name', (t) => {
    let view = render(<ConversationSearchModal {...makeProps()} />)
    t.after(view.cleanup)
    let field = view.$('input[type="search"]')
    let label = view.$('label[for="conversation-search"]')
    assert.equal(field?.id, 'conversation-search')
    assert.equal(label?.textContent, 'Search conversations')
  })

  it('empty query shows all rows including Untitled chat fallback', () => {
    let view = render(<ConversationSearchModal {...makeProps()} />)
    let root = view.$('dialog')!
    assert.ok(root)

    assert.deepEqual(rowTitles(root), [
      'Vendor invoice draft',
      'SPJ accountability letters',
      'Untitled chat',
    ])
    assert.match(root.textContent ?? '', /Recent chats/)

    view.cleanup()
  })

  it('filters titles case-insensitively after debounce', async () => {
    let view = render(<ConversationSearchModal {...makeProps()} />)
    let root = view.$('dialog')!
    let input = root.querySelector('#conversation-search') as HTMLInputElement
    assert.ok(input, 'search input present')
    assert.equal(input.getAttribute('placeholder'), 'Search...')

    input.value = 'SPJ'
    input.dispatchEvent(new dom.Event('input', { bubbles: true }))
    // Wait past the 200ms debounce + microtask apply + update tick.
    await new Promise((r) => setTimeout(r, 350))

    let root2 = view.$('dialog')!
    assert.deepEqual(rowTitles(root2), ['SPJ accountability letters'])

    view.cleanup()
  })

  it('shows empty state when nothing matches', async () => {
    let view = render(<ConversationSearchModal {...makeProps()} />)
    let root = view.$('dialog')!
    let input = root.querySelector('#conversation-search') as HTMLInputElement
    input.value = 'zzz-no-match'
    input.dispatchEvent(new dom.Event('input', { bubbles: true }))
    await new Promise((r) => setTimeout(r, 350))

    let root2 = view.$('dialog')!
    assert.deepEqual(rowTitles(root2), [])
    assert.match(root2.textContent ?? '', /No matching chats/)

    view.cleanup()
  })

  it('close cancels the debounce and drops stale search ticks', async () => {
    let view = render(<ConversationSearchModal {...makeProps()} />)
    let root = view.$('dialog')!
    let input = root.querySelector('#conversation-search') as HTMLInputElement
    input.value = 'spj'
    input.dispatchEvent(new dom.Event('input', { bubbles: true }))
    // Close before the debounce fires — tick must never apply.
    let closeBtn = root.querySelector<HTMLButtonElement>('[aria-label="Close dialog"]')
    assert.ok(closeBtn, 'close button present')
    ;(closeBtn as HTMLElement).click()
    await new Promise((r) => setTimeout(r, 350))

    // List must still show the unfiltered rows.
    let root2 = view.$('dialog')!
    assert.equal(rowTitles(root2).length, 3, 'filter never applied after close')

    view.cleanup()
  })

  it('Escape calls onClose; body scroll is locked while open and restored on cleanup', async () => {
    let closed = 0
    let body = (dom.document.body) as unknown as { style: { overflow: string } }
    body.style.overflow = 'auto'
    let view = render(<ConversationSearchModal {...makeProps({ onClose: () => { closed++ } } as never)} />)
    await new Promise((r) => setTimeout(r, 20))
    assert.equal(body.style.overflow, 'hidden', 'scroll locked after mount')

    view.$('dialog')!.dispatchEvent(new dom.Event('cancel', {cancelable:true}))
    assert.equal(closed, 1, 'Escape closes')

    view.cleanup()
    assert.equal(body.style.overflow, 'auto', 'scroll lock released on teardown (same as before extraction)')
  })

  it('dialog chrome: role=dialog, aria-modal, search input present with label', () => {
    let view = render(<ConversationSearchModal {...makeProps()} />)
    let root = view.$('dialog')!

    let dialog = root.getAttribute('role') === 'dialog' ? root : root.querySelector('[role="dialog"]')
    assert.ok(dialog, 'dialog host present')
    assert.equal(dialog!.getAttribute('aria-modal'), 'true')

    let input = root.querySelector('#conversation-search') as HTMLInputElement
    assert.ok(input, 'search input present')
    assert.ok(root.querySelector('label'), 'sr-only search label present')
    assert.match(input.className, /px-0!/)
    assert.match(root.querySelector('[data-search-results-scroll]')?.className ?? '', /min-h-0.*overflow-y-auto.*pb-4.*hide-scrollbar/)

    view.cleanup()
  })

  it('arrow keys move focus through recent chat results', () => {
    let view = render(<ConversationSearchModal {...makeProps()} />)
    try {
      let root = view.$('dialog')!
      let links = [...root.querySelectorAll<HTMLAnchorElement>('a[data-search-result]')]
      let focused: HTMLAnchorElement | undefined
      for (let link of links) link.focus = () => { focused = link }
      let key = (value: string) => {
        let event = new dom.Event('keydown', { bubbles: true, cancelable: true })
        Object.defineProperty(event, 'key', { value })
        return event
      }
      links[0].dispatchEvent(key('ArrowDown'))
      assert.equal(focused, links[1])
      links[1].dispatchEvent(key('ArrowUp'))
      assert.equal(focused, links[0])
    } finally { view.cleanup() }
  })

  it('reduced motion opens without writing animation styles', async () => {
    let view = render(<ConversationSearchModal {...makeProps()} />)
    await new Promise((resolve) => setTimeout(resolve, 20))
    let dialog = view.$('dialog')!
    assert.equal(dialog.style.opacity, '')
    assert.equal(dialog.style.transform, '')
    view.cleanup()
  })

  it('uses a bounded bottom sheet on mobile and a centered dialog on desktop', () => {
    let view = render(<ConversationSearchModal {...makeProps()} />)
    let dialog = view.$('dialog')!
    assert.match(dialog.className, /bottom-0/)
    assert.match(dialog.className, /md:inset-0/)
    assert.ok(dialog.classList.contains('max-h-[85dvh]'))
    assert.ok(dialog.className.includes('md:h-[min(28.75rem,82dvh)]'))
    assert.ok(!dialog.className.includes('md:h-fit'))
    view.cleanup()
  })
})
