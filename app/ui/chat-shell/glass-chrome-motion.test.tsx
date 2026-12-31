/** Title morph on native `Element.animate()`; the other glass tests fake the springs through `springRef`. */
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
globals.CSSStyleSheet = class { cssRules = []; insertRule() { return 0 } deleteRule() {} }
;(dom.document as unknown as { adoptedStyleSheets: unknown[] }).adoptedStyleSheets = []
let frames: FrameRequestCallback[] = []
globals.requestAnimationFrame = (fn: FrameRequestCallback) => frames.push(fn)
globals.cancelAnimationFrame = (id: number) => { frames[id - 1] = () => {} }
let resize = () => {}
globals.ResizeObserver = class {
  constructor(callback: () => void) { resize = callback }
  observe() {}
  disconnect() {}
}
globals.getComputedStyle = (node: HTMLElement) => ({ clipPath: node.style.getPropertyValue('clip-path') })
let reduced = false
;(dom.window as unknown as Record<string, unknown>).matchMedia = () => ({ matches: reduced })
let linear = true
let asked: string[] = []
globals.CSS = { supports: (property: string, value: string) => { asked.push(`${property}: ${value}`); return linear } }

type Call = { keyframes: PropertyIndexedKeyframes; options: KeyframeAnimationOptions; cancelled: number; onfinish: null | (() => void); cancel(): void }
let calls: Call[] = []
;(dom.window as unknown as { HTMLElement: { prototype: { animate: unknown } } }).HTMLElement.prototype.animate =
  (keyframes: PropertyIndexedKeyframes, options: KeyframeAnimationOptions) => {
    // What Safari below 17.2 does.
    if (!linear && String(options.easing).startsWith('linear(')) throw new TypeError('invalid easing')
    let call: Call = { keyframes, options, cancelled: 0, onfinish: null, cancel() { this.cancelled++ } }
    calls.push(call)
    return call
  }

let { render } = await import('remix/component/test')
let { ShellMainHeader } = await import('./main-header.tsx')
let header = (title: string) => <ShellMainHeader authenticated glassChrome title={title} />
let settle = () => { for (let i = 0; i < 3; i++) for (let frame of frames.splice(0)) frame(0) }

async function retitle(from: number, to: number) {
  let view = render(header('Ringkas laporan ini'))
  let surface = view.$('header [data-glass-surface]') as HTMLElement
  let width = from
  Object.defineProperty(surface.parentElement!, 'offsetWidth', { configurable: true, get: () => width })
  resize()
  width = to
  await view.act(() => view.root.render(header('Ringkas laporan itu')))
  settle()
  let clean = () => {
    for (let node of view.$('header')!.querySelectorAll('span')) assert.equal(node.getAttribute('style') || '', '')
  }
  return { view, surface, clean }
}

beforeEach(() => { calls = []; frames = []; asked = []; linear = true; reduced = false })

describe('title morph on native animations', () => {
  it('1. without linear() support the morph runs on a cubic-bezier of the same length and ends clean', async () => {
    let modern = await retitle(300, 120)
    let duration = calls[0]!.options.duration
    assert.match(String(calls[0]!.options.easing), /^linear\(/)
    modern.view.cleanup()

    calls = []; frames = []; linear = false
    let { view, clean } = await retitle(300, 120)
    assert.ok(asked.includes('animation-timing-function: linear(0, 1)'))
    assert.equal(calls.length, 4)
    for (let call of calls) {
      assert.equal(call.options.easing, 'cubic-bezier(0.22, 1, 0.36, 1)')
      assert.equal(call.options.duration, duration)
      call.onfinish!()
      assert.equal(call.cancelled, 1, 'a finished animation is dropped')
    }
    clean()
    assert.equal(view.$('[data-title-prev]')?.textContent, '')
    view.cleanup()
  })

  it('2. leaving mid-morph cancels every animation, and reduced motion starts none', async () => {
    let { view, clean } = await retitle(120, 300)
    assert.equal(calls.length, 4)
    let nodes = [...view.$('header')!.querySelectorAll('span')]
    view.cleanup()
    assert.ok(calls.every(call => call.cancelled === 1))
    for (let node of nodes) assert.equal(node.getAttribute('style') || '', '')

    calls = []; reduced = true
    let still = await retitle(120, 300)
    assert.equal(calls.length, 0)
    still.clean()
    still.view.cleanup()
    void clean
  })

  it('3. two titles of the same width only crossfade their text', async () => {
    let { view, surface, clean } = await retitle(300, 300.6)
    assert.equal(calls.length, 2, 'the old and the new text')
    for (let call of calls) assert.deepEqual(Object.keys(call.keyframes), ['opacity', 'transform'])
    assert.equal(surface.getAttribute('style') || '', '')
    assert.equal(view.$('[data-title-prev]')?.textContent, 'Ringkas laporan ini')
    for (let call of calls) call.onfinish!()
    clean()
    assert.equal(view.$('[data-title-prev]')?.textContent, '')
    view.cleanup()
  })
})
