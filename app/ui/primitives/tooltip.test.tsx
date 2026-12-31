/** Which input opens a tooltip: mouse hover and a keyboard Tab do; touch and scripted focus never do. */
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { parseHTML } from 'linkedom'

let dom = parseHTML('<!doctype html><html><body></body></html>')
let globals = globalThis as Record<string, unknown>
for (let key of ['document', 'window', 'HTMLElement', 'Element', 'Node', 'NodeList', 'Text', 'Comment',
  'DocumentFragment', 'CharacterData', 'CSSStyleDeclaration', 'MutationObserver', 'customElements']) {
  let value = (dom as unknown as Record<string, unknown>)[key]
  if (value !== undefined) globals[key] = value
}
globals.CSSStyleSheet = class { cssRules = []; insertRule() { return 0 } deleteRule() {} }
;(dom.document as unknown as { adoptedStyleSheets: unknown[] }).adoptedStyleSheets = []
globals.getComputedStyle = () => ({ direction: 'ltr' })
let mousePointer = true
;(dom.window as unknown as Record<string, unknown>).matchMedia = (query: string) => ({
  matches: query.includes('prefers-reduced-motion') || (query === '(hover: hover) and (pointer: fine)' && mousePointer),
})

let { render } = await import('remix/component/test')
let { Tooltip } = await import('./tooltip.tsx')
let WindowEvent = (dom.window as unknown as { Event: new (type: string, init?: object) => Event }).Event
let fire = (node: EventTarget, type: string, init: object = {}) =>
  node.dispatchEvent(Object.assign(new WindowEvent(type, { bubbles: type !== 'focus' && type !== 'blur' }), init))

function mount() {
  let view = render(<Tooltip id="tip" label="Close sidebar" description="Close sidebar" />)
  let panel = view.$('#tip') as HTMLElement
  let open = false
  Object.assign(panel, {
    showPopover: () => { open = true }, hidePopover: () => { open = false }, matches: () => open,
  })
  let box = () => ({ top: 0, left: 0, right: 44, bottom: 44, width: 44, height: 44 }) as DOMRect
  let trigger = view.$('button') as HTMLElement
  trigger.getBoundingClientRect = panel.getBoundingClientRect = box
  let shown = () => { mock.timers.tick(1000); return open }
  return { view, trigger, shown }
}

beforeEach(() => { mousePointer = true; mock.timers.enable({ apis: ['setTimeout'] }) })
afterEach(() => mock.timers.reset())

describe('tooltip input', () => {
  it('a tap never opens it, not even when the tap focuses the trigger', () => {
    let { view, trigger, shown } = mount()
    mousePointer = false
    fire(trigger, 'pointerenter', { pointerType: 'touch' })
    fire(trigger, 'pointerdown', { pointerType: 'touch' })
    fire(trigger, 'focus')
    assert.equal(shown(), false)
    // A phone that reports a mouse pointer still has no hover.
    fire(trigger, 'pointerenter', { pointerType: 'mouse' })
    assert.equal(shown(), false)
    view.cleanup()
  })

  it('scripted focus never opens it, even right after keyboard use', () => {
    let { view, trigger, shown } = mount()
    fire(trigger, 'focus')
    assert.equal(shown(), false)
    fire(trigger, 'blur')
    // Tab to "Open sidebar", Enter: the drawer then moves focus to "Close sidebar" by script.
    fire(document, 'keydown', { key: 'Tab' })
    fire(document, 'keydown', { key: 'Enter' })
    fire(trigger, 'focus')
    assert.equal(shown(), false)
    fire(trigger, 'blur')
    fire(document, 'keydown', { key: 'Tab' })
    fire(document, 'pointerdown')
    fire(trigger, 'focus')
    assert.equal(shown(), false)
    view.cleanup()
  })

  it('mouse hover opens it and leaving closes it', () => {
    let { view, trigger, shown } = mount()
    fire(trigger, 'pointerenter', { pointerType: 'mouse' })
    assert.equal(shown(), true)
    fire(trigger, 'pointerleave', { pointerType: 'mouse' })
    assert.equal(shown(), false)
    view.cleanup()
  })

  it('tabbing onto it opens it, Escape and blur close it', () => {
    let { view, trigger, shown } = mount()
    fire(document, 'keydown', { key: 'Tab' })
    fire(trigger, 'focus')
    assert.equal(shown(), true)
    fire(document, 'keydown', { key: 'Escape' })
    assert.equal(shown(), false)
    fire(trigger, 'blur')
    fire(document, 'keydown', { key: 'Tab' })
    fire(trigger, 'focus')
    assert.equal(shown(), true)
    fire(trigger, 'blur')
    assert.equal(shown(), false)
    view.cleanup()
  })
})
