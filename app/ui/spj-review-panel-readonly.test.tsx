/* Read-only mode of the full-page SPJ review for confirmed drafts. */
import assert from 'node:assert/strict'
import { describe, it, before, after } from 'node:test'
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
// LinkeDOM omits the native defaultValue reflection on inputs.
Object.defineProperty(dom.window.HTMLInputElement.prototype, 'defaultValue', {
  get(this: HTMLInputElement) { return this.getAttribute('value') ?? '' },
  set(this: HTMLInputElement, value: string) { this.setAttribute('value', value) },
})

// Mock fetch globally
let originalFetch = globalThis.fetch
let mockFetch: typeof fetch = async () => new Response('', { status: 200 })

before(() => {
  globalThis.fetch = mockFetch
})

after(() => {
  globalThis.fetch = originalFetch
})

// --- dynamic imports after the shim -----------------------------------------
let { render } = await import('remix/component/test')
let { routes } = await import('../routes.ts')
let { SHELL_COPY } = await import('../utils/chat-shell-copy.ts')
let { SpjReviewPanel } = await import('./spj-review-panel.tsx')

function makeDraft(overrides: Partial<{
  id: string
  knowledge_id: string
  conversation_id?: string | null
  spby_default_mak?: string
  fields: {
    vendor: string
    date: string
    currency: string
    lines: { desc: string; qty: number; unit_price: number; line_total: number; confidence?: number }[]
    confidence?: number
    below_threshold?: boolean
    mak?: string
  }
  document_total_computed: number
  confirmed: boolean
}> = {}) {
  return {
    id: 'draft-1',
    knowledge_id: 'kb-1',
    conversation_id: null as string | null,
    fields: {
      vendor: 'PT Vendor',
      date: '2026-01-15',
      currency: 'IDR',
      lines: [
        { desc: 'Item A', qty: 2, unit_price: 50000, line_total: 100000, confidence: 0.95 },
        { desc: 'Item B', qty: 1, unit_price: 75000, line_total: 75000, confidence: 0.9 },
      ],
    },
    document_total_computed: 175000,
    confirmed: false,
    ...overrides,
  }
}

describe('spj-review-panel confirmed draft', () => {
  it('opens read-only: banner, every editable control disabled, no save or confirm action, no writes', async () => {
    let calls: string[] = []
    globalThis.fetch = (async (url: unknown, init?: RequestInit) => { calls.push(`${init?.method ?? 'GET'} ${String(url)}`); return Response.json({}) }) as typeof fetch
    const draft = makeDraft({ conversation_id: 'chat-a', confirmed: true })
    const fields = { ...draft.fields, evidence: [{ id: 'nota', name: 'Nota.pdf' }, { id: 'toko', name: 'Toko.png' }],
      evidence_ids: ['nota', 'toko'], evidence_roles: { nota: 'receipt', toko: 'store_photo' }, evidence_notes: { toko: 'Catatan' },
      photo_groups: [{ store_photo: 'toko', goods_photo: '', notes: '' }] }
    const view = render(<SpjReviewPanel initialDraft={{ ...draft, fields }} />)
    const panel = view.$('[data-spj-review-panel]')!
    const banner = panel.querySelector('[data-spj-confirmed-banner]')!
    assert.match(banner.textContent ?? '', /Draft sudah dikonfirmasi dan dikunci/)
    assert.ok([...banner.querySelectorAll('button')].some((b) => b.textContent === 'Lihat hasil' && !b.disabled))
    const lock = panel.querySelector(':scope > fieldset')!
    assert.ok(lock.hasAttribute('disabled') && lock.getAttribute('aria-disabled') === 'true')
    const editable = [...panel.querySelectorAll('input, textarea, select')]
    assert.ok(editable.length > 0)
    for (const control of editable) assert.ok(lock.contains(control), `${control.outerHTML.slice(0, 60)} sits in the disabled fieldset`)
    for (const button of lock.querySelectorAll('button')) assert.ok(lock.contains(button))
    const actions = [...panel.querySelectorAll('button')].map((b) => b.textContent?.trim())
    for (const absent of ['Save', 'Simpan', SHELL_COPY.spjReviewConfirm, 'Konfirmasi']) assert.ok(!actions.includes(absent), absent)
    for (const input of panel.querySelectorAll('input, textarea')) input.dispatchEvent(new dom.window.Event('focusout', { bubbles: true }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    assert.deepEqual(calls.filter((call) => !call.startsWith('GET')), [])
    view.cleanup()
  })
})
