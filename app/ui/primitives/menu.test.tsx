/**
 * Menu open/close motion, driven through `menuMotionRef` because linkedom has no Web Animations.
 */
import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import { parseHTML } from 'linkedom'

let dom = parseHTML('<!doctype html><html><body></body></html>')
let globals = globalThis as Record<string, unknown>
for (let key of ['document', 'window', 'HTMLElement', 'Element', 'Node', 'NodeList', 'Text', 'Comment',
  'DocumentFragment', 'CharacterData', 'CSSStyleDeclaration', 'MutationObserver', 'customElements']) {
  let value = (dom as unknown as Record<string, unknown>)[key]
  if (value !== undefined) globals[key] = value
}
let tokens: Record<string, string> = { '--duration-oai-menu-open': '160ms', '--duration-oai-menu': '120ms' }
globals.getComputedStyle = () => ({ direction: 'ltr', getPropertyValue: (name: string) => tokens[name] ?? '' })
globals.CSSStyleSheet = class { cssRules: unknown[] = []; insertRule() { return 0 } deleteRule() {} }
;(dom.document as unknown as { adoptedStyleSheets: unknown[] }).adoptedStyleSheets = []
let proto = dom.window.HTMLElement.prototype as unknown as Record<string, unknown>
let matches = proto.matches as (this: Element, selector: string) => boolean
Object.assign(proto, {
  // linkedom has no popover API or layout.
  showPopover(this: HTMLElement) { this.setAttribute('data-popover-open', '') },
  hidePopover(this: HTMLElement) { this.removeAttribute('data-popover-open') },
  getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
  matches(this: Element, selector: string) {
    return selector === ':popover-open' ? this.hasAttribute('data-popover-open') : matches.call(this, selector)
  },
})
let reduced = false
window.matchMedia = () => ({ matches: reduced }) as MediaQueryList

let { render } = await import('remix/component/test')
let { Menu } = await import('./menu.tsx')
let { menuMotionRef } = await import('../../utils/motion.ts')

type Motion = typeof menuMotionRef.current
type Call = { to: Parameters<Motion>[1]; options: Parameters<Motion>[2]; startOpacity: string; stopped: boolean; cancelled: boolean; finish(): void }
let calls: Call[] = []
menuMotionRef.current = (node, to, options) => {
  let call: Call = { to, options, startOpacity: node.style.opacity || '', stopped: false, cancelled: false, finish() {} }
  calls.push(call)
  return {
    stop() { call.stopped = true },
    cancel() { call.cancelled = true },
    then(onFinish) { call.finish = onFinish },
  }
}

function mount() {
  let view = render(<Menu id="row" label="Actions" items={[{ label: 'Rename' }, { label: 'Delete' }]} />)
  let panel = view.$('#row') as HTMLElement
  let trigger = view.$('#row-trigger') as HTMLElement
  return {
    view, panel,
    toggle: () => view.act(() => trigger.click()),
    isOpen: () => panel.hasAttribute('data-popover-open'),
    inlineMotion: () => ['opacity', 'transform', 'transform-origin'].map((name) => panel.style.getPropertyValue(name) || ''),
  }
}

describe('Menu motion', () => {
  beforeEach(() => { calls = []; reduced = false })

  it('opens over 0.16s easeIn from a hidden start style and clears inline styles on finish', async (t) => {
    let menu = mount()
    t.after(menu.view.cleanup)
    await menu.toggle()
    assert.ok(menu.isOpen())
    assert.deepEqual(calls.map(({ to, options, startOpacity }) => ({ to, options, startOpacity })), [
      { to: { opacity: 1, transform: 'none' }, options: { duration: 0.16, ease: 'easeIn' }, startOpacity: '0' },
    ])
    calls[0]!.finish()
    assert.deepEqual(menu.inlineMotion(), ['', '', ''])
  })

  it('closes over 0.12s easeOut and hides only after the animation resolves', async (t) => {
    let menu = mount()
    t.after(menu.view.cleanup)
    await menu.toggle()
    calls[0]!.finish()
    await menu.toggle()
    assert.deepEqual(calls[1]!.to, { opacity: 0, transform: 'scale(0.96)' })
    assert.deepEqual(calls[1]!.options, { duration: 0.12, ease: 'easeOut' })
    assert.ok(menu.isOpen())
    assert.equal(menu.panel.inert, true)
    calls[1]!.finish()
    assert.equal(menu.isOpen(), false)
    assert.equal(menu.panel.inert, false)
    assert.deepEqual(menu.inlineMotion(), ['', '', ''])
  })

  it('reopens mid-close by stopping the close, without resetting to the start style', async (t) => {
    let menu = mount()
    t.after(menu.view.cleanup)
    await menu.toggle()
    calls[0]!.finish()
    await menu.toggle()
    await menu.toggle()
    assert.equal(calls[1]!.stopped, true)
    assert.deepEqual(calls[2]!.to, { opacity: 1, transform: 'none' })
    assert.equal(calls[2]!.startOpacity, '')
    assert.ok(menu.isOpen())
    assert.equal(menu.panel.inert, false)
  })

  it('shows and hides at once without animating under reduced motion', async (t) => {
    reduced = true
    let menu = mount()
    t.after(menu.view.cleanup)
    await menu.toggle()
    assert.ok(menu.isOpen())
    assert.deepEqual(menu.inlineMotion(), ['', '', ''])
    await menu.toggle()
    assert.equal(menu.isOpen(), false)
    assert.equal(calls.length, 0)
  })

  it('cancels a running animation when the menu unmounts', async () => {
    let menu = mount()
    await menu.toggle()
    menu.view.cleanup()
    assert.equal(calls[0]!.cancelled, true)
  })
})
