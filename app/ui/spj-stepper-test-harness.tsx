// Shared linkedom setup for the SPJ stepper test files; import before rendering.
import assert from 'node:assert/strict'
import { parseHTML } from 'linkedom'

export let dom = parseHTML('<!doctype html><html><body></body></html>')
export let globals = globalThis as Record<string, unknown>
for (let key of ['document', 'window', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Element', 'Node', 'NodeList', 'Text', 'Comment',
  'DocumentFragment', 'CharacterData', 'CSSStyleDeclaration', 'MutationObserver', 'customElements',
  'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  let value = (dom as unknown as Record<string, unknown>)[key]
  if (value !== undefined) globals[key] = value
}
Object.assign(dom.window.HTMLElement.prototype, {
  showModal(this: HTMLElement) { this.setAttribute('open', '') },
  close(this: HTMLElement) { this.removeAttribute('open') },
})
;(dom.window as unknown as { matchMedia: () => { matches: boolean } }).matchMedia = () => ({ matches: true })
class FakeCSSStyleSheet {
  cssRules: { cssText: string }[] = []
  insertRule(rule: string, index = 0) { this.cssRules.splice(index, 0, { cssText: rule }); return index }
  deleteRule(index: number) { this.cssRules.splice(index, 1) }
}
globals.CSSStyleSheet = FakeCSSStyleSheet
;(dom.document as unknown as { adoptedStyleSheets: unknown[] }).adoptedStyleSheets = []

export let { render } = await import('remix/component/test')
export let { routes } = await import('../routes.ts')
export let { SpjDraftStepper } = await import('./spj-draft-stepper.tsx')
export let { spjDetailsFromFields, spjSuggestedSlotsFromFields } = await import('./spj-package-fields.tsx')
import type { SpjDraftSerializable } from './spj-review-panel.tsx'

export function change(element: Element, type: 'change' | 'input' = 'change') {
  element.dispatchEvent(new dom.window.Event(type, { bubbles: true }))
}

export function makeDraft(overrides: Record<string, unknown> = {}): SpjDraftSerializable {
  return {
    id: 'draft-1', knowledge_id: 'kb-1', conversation_id: 'chat-1', document_total_computed: 2000,
    confirmed: false, revision: 'rev-1', fields: {
      vendor: 'Toko Uji', date: '2026-11-24', currency: 'IDR', activity: 'Kegiatan', program: 'Sistem Informasi',
      payee: 'Bendahara', purpose: 'Kertas kegiatan', recipient_nip: '001',
      lines: [{ desc: 'Kertas A4', qty: 2, unit_price: 1000, line_total: 2000, spby_index: 0, file_id: 'receipt' }],
      evidence: [
        { id: 'receipt', name: 'nota.jpg', receipt_hint: true, source_role: 'receipt_ocr' },
        { id: 'store', name: 'toko.jpg', source_role: 'user_photo' }, { id: 'goods', name: 'barang.jpg', source_role: 'user_photo' },
      ], evidence_ids: ['receipt', 'store', 'goods'],
      evidence_roles: { receipt: 'receipt', store: 'store_photo', goods: 'goods_photo' },
      photo_groups: [{ vendor: 'Toko Uji', store_photo: 'store', goods_photo: 'goods' }],
      evidence_notes: {},
    }, ...overrides,
  } as unknown as SpjDraftSerializable
}

export function button(view: ReturnType<typeof render>, label: string): HTMLButtonElement {
  let found = Array.from(view.container.querySelectorAll('button')).find((item) => item.getAttribute('aria-label') === label || item.textContent?.includes(label))
  assert.ok(found, `button ${label} exists`)
  return found
}

export async function tick() { await new Promise<void>((resolve) => setImmediate(resolve)) }
export async function confirmationResponse(input: RequestInfo | URL, init?: RequestInit): Promise<Response | null> {
  let url = String(input)
  if (url === routes.spj.update.href({ draftId: 'draft-1' })) return Response.json({})
  if (url.startsWith(routes.spj.exportDraft.href({ draftId: 'draft-1' })))
    return new Response('%PDF', { headers: { 'X-SPJ-Revision': '1.digest' } })
  if (url === routes.spj.confirm.href({ draftId: 'draft-1' })) {
    assert.equal(init?.method, 'POST')
    assert.equal(new Headers(init?.headers).get('X-SPJ-Revision'), '1.digest')
    return Response.json({ confirmed: true })
  }
  return null
}
export async function press(view: ReturnType<typeof render>, label: string) {
  button(view, label).click()
  await tick()
}

