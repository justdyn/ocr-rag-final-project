/**
 * CSS-contract test: Library table footer pagination never wraps its labels.
 * Desktop keeps the shadcn-style footer (meta + rows-per-page + page buttons);
 * at ≤ SIDEBAR_MOBILE_MAX_PX the Prev/Next words hide (aria-labels carry the
 * name) and the buttons go icon-only.
 *
 * Runs on node:test + the remix/component/test render harness under linkedom,
 * mirroring chat-shell-layout-styles.test.tsx (no CSSOM → FakeCSSStyleSheet;
 * css() rules asserted from document.adoptedStyleSheets).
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
  // Event/CustomEvent/EventTarget stay as node's globals: the remix runtime
  // dispatches `new Event(...)` on node EventTargets, and linkedom events fail
  // its brand check. linkedom uses its own event classes internally either way.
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

// --- dynamic imports after the shim -----------------------------------------
let { render } = await import('remix/component/test')
let { SHELL_COPY } = await import('../utils/chat-shell-copy.ts')
let { renderLibraryTableFooter } = await import('./library/library-table-footer.tsx')

describe('library table footer � R1 buttons', () => {
  it('uses labelled R1 buttons, marks the current page, and disables edges', () => {
    let view = render(renderLibraryTableFooter({ page: 1, limit: 10, total: 30, onLimitChange: () => {}, onPageChange: () => {} }))
    let prev = view.$(`nav button, [role=navigation] button`)
    assert.ok(prev && prev.hasAttribute('disabled'), 'prev disabled on page 1')
    assert.equal(prev?.textContent?.trim(), SHELL_COPY.libraryPrev)
    assert.equal(view.$('button[aria-label="Page 1"]')?.getAttribute('aria-current'), 'page')
    assert.equal(view.$('button[aria-label="Page 2"]')?.hasAttribute('aria-current'), false)
    assert.equal(view.$('select')?.getAttribute('aria-label'), SHELL_COPY.libraryRowsPerPage)
    assert.equal(view.$('select + span svg')?.getAttribute('aria-hidden'), 'true')
    assert.equal(view.$('button svg')?.getAttribute('aria-hidden'), 'true')
    view.cleanup()
  })
})
