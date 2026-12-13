import assert from 'node:assert/strict'
import { test } from 'node:test'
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
const { render } = await import('remix/component/test')
const { AdminUsersPanel } = await import('./admin-users-panel.tsx')
const user = { id: 'u1', name: 'Budi', email: 'budi@example.com', role: 'admin',
  active: true, profile_image_url: null, created_at: 1797000000, last_active_at: null }

test('sort, pagination and debounced search request the selected page', async ctx => {
  let calls: URLSearchParams[] = []
  ctx.mock.method(globalThis, 'fetch', async (href: string) => {
    let url = new URL(href, 'http://test')
    assert.equal(url.pathname, '/admin/users/list')
    calls.push(url.searchParams)
    return Response.json({ items: [user], total: 30, page: Number(url.searchParams.get('page')), limit: 20 })
  })
  const view = render(<AdminUsersPanel initialPage={{ items: [user], total: 30, page: 1, limit: 20 }} viewerId="u1" />)
  try {
    view.container.querySelector('th button')!.dispatchEvent(new dom.Event('click', { bubbles: true }))
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.equal(calls[0]?.get('order_by'), 'name')
    assert.equal(view.container.querySelector('th')?.getAttribute('aria-sort'), 'ascending')
    const next = [...view.container.querySelectorAll('nav button')].find(button => button.textContent === 'Berikutnya')!
    next.dispatchEvent(new dom.Event('click', { bubbles: true }))
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.equal(calls[1]?.get('page'), '2')
    const search = view.container.querySelector<HTMLInputElement>('input[type=search]')!
    for (const q of ['Bu', 'Budi']) {
      search.value = q
      search.dispatchEvent(new dom.Event('input', { bubbles: true }))
    }
    assert.equal(calls.length, 2)
    await new Promise(resolve => setTimeout(resolve, 330))
    assert.equal(calls.length, 3)
    assert.equal(calls[2]?.get('q'), 'Budi')
    assert.equal(calls[2]?.get('page'), '1')
  } finally { view.cleanup() }
})

test('edit disables own role and confirms deactivation of another user', async () => {
  for (const viewerId of ['u1', 'u2']) {
    const view = render(<AdminUsersPanel initialPage={{ items: [user], total: 1, page: 1, limit: 20 }} viewerId={viewerId} />)
    try {
      view.container.querySelector('tbody td:nth-child(2) button')!.dispatchEvent(new dom.Event('click', { bubbles: true }))
      await new Promise(resolve => setTimeout(resolve, 0))
      assert.equal(view.container.querySelector('select')?.hasAttribute('disabled'), viewerId === 'u1')
      if (viewerId === 'u2') {
        const toggle = view.container.querySelector<HTMLInputElement>('[role=switch]')!
        toggle.checked = false
        toggle.dispatchEvent(new dom.Event('change', { bubbles: true }))
        await new Promise(resolve => setTimeout(resolve, 0))
        assert.match(view.container.textContent ?? '', /Nonaktifkan Budi\?/)
        assert.match(view.container.textContent ?? '', /tidak akan bisa masuk lagi/)
      }
    } finally { view.cleanup() }
  }
})

test('add form declares password constraints, shows duplicate error, and restores focus', async ctx => {
  ctx.mock.method(globalThis, 'fetch', async () =>
    Response.json({ detail: 'Email already registered' }, { status: 409 }))
  const original = globalThis.FormData
  globalThis.FormData = class extends original {
    constructor() {
      super()
      this.set('name', 'Budi')
      this.set('email', 'budi@example.com')
      this.set('role', 'user')
      this.set('password', 'test-password')
    }
  }
  const view = render(<AdminUsersPanel initialPage={{ items: [user], total: 1, page: 1, limit: 20 }} viewerId="u1" />)
  try {
    const opener = [...view.container.querySelectorAll('button')].find(button => button.textContent === 'Tambah pengguna')!
    const focus = ctx.mock.method(opener, 'focus')
    opener.dispatchEvent(new dom.Event('click', { bubbles: true }))
    await new Promise(resolve => setTimeout(resolve, 0))
    const password = view.container.querySelector('input[name=password]')!
    assert.equal(password.getAttribute('minlength'), '8')
    assert.equal(password.hasAttribute('required'), true)
    view.container.querySelector('dialog form')!.dispatchEvent(new dom.Event('submit', { bubbles: true, cancelable: true }))
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.match(view.container.querySelector('[role=alert]')?.textContent ?? '', /Email sudah terdaftar/)
    view.container.querySelector('button[aria-label=Tutup]')!.dispatchEvent(new dom.Event('click', { bubbles: true }))
    assert.equal(focus.mock.callCount(), 1)
  } finally {
    view.cleanup()
    globalThis.FormData = original
  }
})
