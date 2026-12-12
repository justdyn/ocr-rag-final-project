import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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
;(globals as { getComputedStyle: () => { direction: string } }).getComputedStyle = () => ({ direction: 'ltr' })
class FakeCSSStyleSheet {
  cssRules: { cssText: string }[] = []
  insertRule(rule: string, index = 0) { this.cssRules.splice(index, 0, { cssText: rule }); return index }
  deleteRule(index: number) { this.cssRules.splice(index, 1) }
}
globals.CSSStyleSheet = FakeCSSStyleSheet
;(dom.document as unknown as { adoptedStyleSheets: unknown[] }).adoptedStyleSheets = []

let { render } = await import('remix/component/test')
let { LibraryFilter } = await import('./library-filter.tsx')
let compiledCss = readFileSync(new URL('../../../public/tailwind.css', import.meta.url), 'utf8')

describe('library filter', () => {
  it('exposes the three existing filters as a labelled radio group', () => {
    let view = render(<LibraryFilter value="all" onChange={() => {}} />)
    let group = view.$('[role="radiogroup"]')!
    assert.equal(group.getAttribute('aria-label'), 'Library filters')
    assert.deepEqual([...group.querySelectorAll('[role="radio"]')].map(node => node.textContent?.trim()), ['All', 'Images', 'Documents'])
    assert.equal(group.querySelector('[aria-checked="true"]')?.textContent?.trim(), 'All')
    assert.equal(group.querySelectorAll('[aria-checked="false"][tabindex="-1"]').length, 2)
    view.cleanup()
  })

  it('Arrow keys, Home and End select and focus the matching segment', () => {
    let selected: string[] = []
    let view = render(<LibraryFilter value="all" onChange={value => selected.push(value)} />)
    try {
      let all = view.$('[data-library-filter="all"]')!
      let focused = ''
      for (let button of view.$$('button[role="radio"]')) {
        ;(button as HTMLButtonElement).focus = () => { focused = button.getAttribute('data-library-filter') ?? '' }
      }
      let key = (value: string) => {
        let event = new dom.Event('keydown', { bubbles: true, cancelable: true })
        Object.defineProperty(event, 'key', { value })
        return event
      }
      all.focus()
      focused = ''
      all.dispatchEvent(key('ArrowRight'))
      assert.deepEqual(selected, ['images'])
      assert.equal(focused, 'images')
      focused = ''
      view.$('[data-library-filter="images"]')!.dispatchEvent(key('End'))
      assert.deepEqual(selected, ['images', 'documents'])
      assert.equal(focused, 'documents')
      focused = ''
      view.$('[data-library-filter="documents"]')!.dispatchEvent(key('Home'))
      assert.equal(selected.at(-1), 'all')
      assert.equal(focused, 'all')
    } finally { view.cleanup() }
  })

  it('keeps its CSS indicator transition opt-in under reduced motion', () => {
    let view = render(<LibraryFilter value="images" onChange={() => {}} />)
    let root = view.$('[role="radiogroup"]')!
    assert.equal(root.getAttribute('data-filter-index'), '1')
    assert.match(root.className, /inline-flex.*h-\[38px\].*w-\[230px\].*p-\[4px\]/)
    let indicator = view.$('.library-filter-indicator')!
    assert.match(indicator.className, /h-\[30px\].*w-\[74px\].*bg-white/)
    for (let segment of view.$$('[role="radio"]')) {
      assert.match(segment.className, /h-\[30px\].*w-\[74px\].*justify-center/)
    }
    view.cleanup()
  })

  it('compiles the white 74px indicator and three 74px travel positions over the secondary track', () => {
    assert.match(compiledCss, /--color-oai-bg-secondary:\s*#e8e8e8/)
    assert.match(compiledCss, /\.bg-white\s*\{\s*background-color:\s*var\(--color-white\)/)
    assert.match(compiledCss, /\.library-filter-indicator\s*\{\s*width:\s*74px;\s*transition:\s*transform var\(--motion-base\) var\(--ease-out\)/)
    assert.match(compiledCss, /data-filter-index="1"[^}]*\{\s*transform:\s*translateX\(74px\)/)
    assert.match(compiledCss, /data-filter-index="2"[^}]*\{\s*transform:\s*translateX\(148px\)/)
    assert.match(compiledCss, /\.h-\\\[30px\\\]\s*\{\s*height:\s*30px/)
  })
})
