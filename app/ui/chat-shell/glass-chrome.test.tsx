/**
 * Liquid Glass chrome: header capsule, composer pill, scroll button, drawer close button.
 * linkedom has no layout or Web Animations, so geometry is stubbed and springs run through `springRef`.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { parseHTML } from 'linkedom'

let dom = parseHTML('<!doctype html><html><body></body></html>')
let globals = globalThis as Record<string, unknown>
for (let key of ['document', 'window', 'HTMLElement', 'Element', 'Node', 'NodeList', 'Text', 'Comment',
  'DocumentFragment', 'CharacterData', 'CSSStyleDeclaration', 'MutationObserver', 'customElements', 'getComputedStyle']) {
  let value = (dom as unknown as Record<string, unknown>)[key]
  if (value !== undefined) globals[key] = value
}
class FakeCSSStyleSheet {
  cssRules: { cssText: string }[] = []
  insertRule(rule: string, index = 0) { this.cssRules.splice(index, 0, { cssText: rule }); return index }
  deleteRule(index: number) { this.cssRules.splice(index, 1) }
}
globals.CSSStyleSheet = FakeCSSStyleSheet
;(dom.document as unknown as { adoptedStyleSheets: unknown[] }).adoptedStyleSheets = []

let frames: FrameRequestCallback[] = []
globals.requestAnimationFrame = (fn: FrameRequestCallback) => frames.push(fn)
globals.cancelAnimationFrame = (id: number) => { frames[id - 1] = () => {} }
let resized: (() => void)[] = []
globals.ResizeObserver = class {
  constructor(callback: () => void) { resized.push(callback) }
  observe() {}
  disconnect() {}
}
let reduced = false
let reads = 0
// linkedom resolves no styles; the header only asks for the clip it wrote itself.
globals.getComputedStyle = (node: HTMLElement) => ({ clipPath: node.style.getPropertyValue('clip-path') })
;(dom.window as unknown as Record<string, unknown>).matchMedia = () => ({ matches: reduced })

let { render } = await import('remix/component/test')
let { springRef, springTiming } = await import('../../utils/motion.ts')
let { ShellMainHeader } = await import('./main-header.tsx')
let { ComposerInput } = await import('./composer-input.tsx')
let { ChatDockControls } = await import('../chat-dock-controls.tsx')
let { sidebarHeaderActionsStyle } = await import('../styles/chat-shell/sidebar-styles.ts')
let { composerDockStyle } = await import('../styles/chat-shell/composer-dock-styles.ts')
let { composerPillStyle } = await import('../styles/chat-shell/composer-styles.ts')

type Run = { node: HTMLElement; keyframes: Record<string, string[] | number[]>; cancelled: boolean; finish: () => void }
let runs: Run[] = []
let originalSpring = springRef.current
let WindowEvent = (dom.window as unknown as { Event: new (type: string, init?: object) => Event }).Event
let fire = (node: Element, type: string, init: object = {}) =>
  node.dispatchEvent(Object.assign(new WindowEvent(type, { bubbles: true }), init))
let rulesFor = (node: Element) => (document.adoptedStyleSheets as unknown as FakeCSSStyleSheet[])
  .flatMap(sheet => sheet.cssRules.map(rule => rule.cssText)).filter(text => [...node.classList].some(name => name.startsWith('rmxc-') && text.includes(name))).join('\n')
let flushFrames = () => { for (let frame of frames.splice(0)) frame(0) }
let settle = () => { flushFrames(); flushFrames(); flushFrames() }

beforeEach(() => {
  runs = []; frames = []; resized = []; reduced = false
  springRef.current = (node, keyframes) => {
    let finish = () => {}
    let run: Run = { node, keyframes, cancelled: false, finish: () => finish() }
    // What animateMini leaves inline when it finishes.
    for (let [name, values] of Object.entries(keyframes)) node.style.setProperty(name, String(values.at(-1)))
    runs.push(run)
    return { cancel: () => { run.cancelled = true }, then: (done: () => void) => { finish = done } }
  }
})
afterEach(() => { springRef.current = originalSpring })

function header(title: string, hideTitle = false) {
  return <ShellMainHeader authenticated glassChrome title={title} hideTitle={hideTitle} />
}
/** The capsule is `now` wide; its surface still paints at `was`. */
function widths(view: { $(selector: string): Element | null }, was: number, now: number) {
  let surface = view.$('header [data-glass-surface]') as HTMLElement
  let width = was
  reads = 0
  Object.defineProperty(surface.parentElement!, 'offsetWidth', { configurable: true, get: () => { reads++; return width } })
  for (let resize of resized) resize()
  width = now
  return surface
}
let composerProps = {
  draft: '', attachments: null as import('remix/component').RemixNode, streaming: false, uploading: false,
  uploadPending: false, spjDraftLoading: false, onInput() {}, onAttach() {}, onSend() {}, onSpjDraft() {},
}

let dock = (visible: boolean) => <ChatDockControls showScrollFab={visible} streaming={false} empty={false}
  onJumpToBottom={() => {}} onScrollFabRef={() => {}} onGeneratingRef={() => {}} onDotRef={() => {}} />
/** Declarations of every rule whose selector ends at the button itself, not at its children. */
let ownRules = (node: Element) => rulesFor(node).replace(/[^{};]*>[^{}]*\{[^{}]*\}/g, '')

describe('liquid glass chrome', () => {
  it('1. toggle and title share one capsule with exactly one glass surface', () => {
    let view = render(header('Receipts'))
    let surfaces = view.$('header')!.querySelectorAll('[data-glass-surface]')
    assert.equal(surfaces.length, 1)
    let capsule = surfaces[0]!.parentElement!
    assert.ok(capsule.querySelector('button[aria-label="Open sidebar"]'))
    assert.equal(capsule.querySelector('[aria-label="Page title"]')?.textContent, 'Receipts')
    assert.equal(surfaces[0]!.getAttribute('aria-hidden'), 'true')
    view.cleanup()
  })

  it('2. the header surface node survives a title change and hideTitle toggling', async () => {
    let view = render(header('One'))
    let surface = view.$('header [data-glass-surface]')
    assert.ok(surface)
    for (let next of [header('Two'), header('Two', true), header('Three')]) {
      await view.act(() => view.root.render(next))
      assert.equal(view.$('header [data-glass-surface]'), surface)
    }
    view.cleanup()
  })

  it('3. a title change crossfades the text, morphs the surface and leaves no inline styles', async () => {
    let view = render(header('Creating SPJ from Attachments'))
    let surface = widths(view, 300, 100)
    await view.act(() => view.root.render(header('Tensho')))
    // The old look is held until the render that caused the change has painted.
    assert.equal(reads, 1, 'only the observer has measured: the render forces no layout')
    flushFrames()
    assert.equal(runs.length, 0)
    assert.equal(surface.style.getPropertyValue('clip-path'), 'inset(0px 0px 0px 0px round 22px)')
    settle()
    let previous = view.$('[data-title-prev]') as HTMLElement
    let morph = runs.find(run => run.node === surface)
    // Clipped from its old width to the new one, so the ends stay round and no frame needs layout.
    assert.deepEqual(morph?.keyframes, { clipPath: ['inset(0px 0px 0px 0px round 22px)', 'inset(0px 200px 0px 0px round 22px)'] })
    assert.equal(surface.style.width, '300px')
    assert.equal(previous.textContent, 'Creating SPJ from Attachments')
    assert.equal(previous.parentElement, surface, 'the surface clips the outgoing title')
    assert.equal(runs.length, 4)
    // The cap only moves: a no-op opacity keyframe kept it off the compositor.
    assert.deepEqual(runs.slice(1).map(run => Object.keys(run.keyframes)), [['transform'], ['opacity', 'transform'], ['opacity', 'transform']])
    for (let run of [...runs]) run.finish()
    for (let run of runs) assert.equal(run.node.getAttribute('style') || '', '')
    assert.equal(previous.textContent, '')

    // New chat hides the title: the capsule still springs down to the toggle.
    widths(view, 100, 44)
    await view.act(() => view.root.render(header('Tensho', true)))
    settle()
    assert.deepEqual(runs[4]?.keyframes, { clipPath: ['inset(0px 0px 0px 0px round 22px)', 'inset(0px 56px 0px 0px round 22px)'] })
    for (let run of runs.slice(4)) run.finish()
    assert.equal(surface.getAttribute('style') || '', '')

    let before = runs.length
    await view.act(() => view.root.render(header('Again')))
    settle()
    let running = runs.slice(before)
    assert.equal(running.length, 4)
    view.cleanup()
    for (let run of running) {
      assert.ok(run.cancelled)
      assert.equal(run.node.getAttribute('style') || '', '')
    }
  })

  it('4. the composer has one surface and its own buttons stay plain', () => {
    let view = render(<ComposerInput {...composerProps} />)
    let form = view.$('form')!
    assert.equal(form.querySelectorAll('.oai-glass').length, 1)
    assert.equal(form.querySelector('.oai-glass')!.parentElement, form)
    assert.equal(form.querySelectorAll('button').length, 3)
    assert.equal(form.querySelectorAll('button.oai-glass, button .oai-glass').length, 0)
    view.cleanup()
  })

  it('5. going multiline morphs the surface by transform and never sizes the form inline', async () => {
    let view = render(<ComposerInput {...composerProps} />)
    let form = view.$('form') as HTMLElement
    let field = view.$('textarea[name="message"]') as HTMLElement
    let tall = false
    Object.defineProperty(form, 'offsetHeight', { get: () => tall ? 104 : 56 })
    Object.defineProperty(field, 'offsetTop', { get: () => 16 })
    Object.defineProperty(field, 'offsetLeft', { get: () => tall ? 10 : 52 })
    for (let resize of resized) resize()
    flushFrames()
    assert.equal(runs.length, 0)
    tall = true
    await view.act(() => view.root.render(<ComposerInput {...composerProps} draft={'a\nb'} />))
    flushFrames()
    settle()
    let surface = runs.find(run => run.node.matches('[data-glass-surface]'))
    assert.deepEqual(surface?.keyframes, { transform: [`scaleY(${56 / 104})`, 'scaleY(1)'] })
    assert.deepEqual(runs.find(run => run.node === field)?.keyframes,
      { transform: ['translate(42px, 48px)', 'translate(0px, 0px)'] })
    assert.equal(form.style.height || '', '')
    assert.equal(form.style.borderRadius || '', '')
    for (let run of [...runs]) run.finish()
    for (let run of runs) assert.equal(run.node.getAttribute('style') || '', '')
    view.cleanup()
  })

  it('5b. lines after the second never animate', async () => {
    let view = render(<ComposerInput {...composerProps} draft={'a\nb'} />)
    let form = view.$('form') as HTMLElement
    let field = view.$('textarea[name="message"]') as HTMLElement
    let height = 104
    Object.defineProperty(form, 'offsetHeight', { get: () => height })
    Object.defineProperty(field, 'offsetTop', { get: () => 16 })
    Object.defineProperty(field, 'offsetLeft', { get: () => 10 })
    for (let resize of resized) resize()
    settle()
    height = 128
    await view.act(() => view.root.render(<ComposerInput {...composerProps} draft={'a\nb\nc'} />))
    flushFrames()
    settle()
    assert.equal(runs.length, 0)
    view.cleanup()
  })

  it('6. pointer, Enter and Space press the toggle and send, and always release', () => {
    let head = render(header('Receipts'))
    let composer = render(<ComposerInput {...composerProps} draft="hi" />)
    let toggle = head.$('button[aria-label="Open sidebar"]') as HTMLElement
    let send = composer.$('button[aria-label="Send message"]') as HTMLElement
    for (let button of [toggle, send]) {
      for (let [down, up, init] of [
        ['pointerdown', 'pointerup', {}], ['pointerdown', 'pointercancel', {}], ['pointerdown', 'pointerleave', {}],
        ['keydown', 'keyup', { key: 'Enter' }], ['keydown', 'blur', { key: ' ' }],
      ] as const) {
        fire(button, down, init)
        assert.equal(button.dataset.pressed, 'true', down)
        fire(button, up, init)
        assert.equal(button.dataset.pressed, undefined, up)
      }
      fire(button, 'keydown', { key: 'Tab' })
      assert.equal(button.dataset.pressed, undefined)
      assert.equal(button.getAttribute('style') || '', '')
    }
    assert.match(rulesFor(toggle), /data-pressed="true"\]\s*>\s*svg[^}]*scale\(0\.96\)/)
    assert.match(rulesFor(send), /data-pressed="true"[^}]*scale\(0\.96\)/)
    head.cleanup()
    composer.cleanup()
  })

  it('7. reduced motion starts no springs', async () => {
    reduced = true
    let head = render(header('One'))
    widths(head, 300, 100)
    await head.act(() => head.root.render(header('Two')))
    assert.equal(head.$('[data-title-prev]')?.textContent, '')
    let composer = render(<ComposerInput {...composerProps} />)
    for (let resize of resized) resize()
    flushFrames()
    await composer.act(() => composer.root.render(<ComposerInput {...composerProps} draft={'a\nb'} />))
    flushFrames()
    assert.equal(runs.length, 0)
    assert.match(rulesFor(head.$('button[aria-label="Open sidebar"]')!),
      /prefers-reduced-motion: no-preference[\s\S]*scale\(0\.96\)/)
    head.cleanup()
    composer.cleanup()
  })

  it('8. the surface is solid by default and glass only where it is supported and wanted', () => {
    let css = readFileSync(new URL('../../assets/tailwind.css', import.meta.url), 'utf8')
    let base = css.match(/\n\.oai-glass \{[\s\S]*?\n\}/)?.[0] ?? ''
    assert.match(base, /background: var\(--color-oai-bg-primary\)/)
    assert.doesNotMatch(base, /backdrop-filter/)
    let at = css.indexOf('@supports (backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))')
    assert.ok(at > 0)
    assert.equal(css.slice(0, at).includes('backdrop-filter:'), false)
    // Safari lacks prefers-reduced-transparency, so glass is on by default and `reduce` turns it off.
    assert.match(css.slice(at), /^@supports[^{]*\{\s*@media \(forced-colors: none\) \{\s*\.oai-glass \{[^}]*-webkit-backdrop-filter: blur/)
    assert.match(css.slice(at), /@media \(prefers-reduced-transparency: reduce\) \{\s*\.oai-glass \{[^}]*background: var\(--color-oai-bg-primary\)[^}]*backdrop-filter: none/)
    for (let token of ['glass', 'glass-strong', 'glass-edge', 'glass-light']) {
      assert.equal(css.split(`--color-oai-${token}:`).length - 1, 2, `${token} has a light and a dark value`)
    }
    let view = render(<div mix={composerPillStyle} />)
    assert.doesNotMatch(rulesFor(view.$('div')!), /--chat-dock-depth/)
    assert.doesNotMatch(css.slice(css.indexOf('\n.oai-glass')), /--chat-dock-depth/)
    view.cleanup()
  })

  it('9. the drawer close button is a plain icon like Search, with a 44px target', () => {
    let view = render(<div mix={sidebarHeaderActionsStyle} />)
    let rules = rulesFor(view.$('div')!)
    let drawer = rules.slice(rules.search(/@media \(max-width: 767px\)/))
    assert.match(drawer, /Close sidebar/)
    assert.doesNotMatch(rules, /glass|box-shadow|background(-color)?:|border|9999px|[^-]color:/)
    // Search is a 32px button around a 20px icon; 6px of unfilled padding makes 44.
    assert.match(drawer, /width: 44px;\s*height: 44px;\s*padding: 6px;\s*background-clip: content-box/)
    // Rounded corners do not take taps, so a square overlay does.
    assert.match(drawer, /::after[^{]*\{[^}]*position: absolute;\s*inset: 0/)
    assert.match(drawer, /svg[^{]*\{\s*width: 20px !important;\s*height: 20px !important/)
    view.cleanup()
  })

  it('10. leaving before the morph starts clears the held pose', async () => {
    let view = render(header('Creating SPJ from Attachments'))
    let surface = widths(view, 300, 100)
    await view.act(() => view.root.render(header('Tensho')))
    flushFrames()
    let held = [surface, ...view.$('header')!.querySelectorAll('[aria-label="Page title"] span, [data-glass-surface] span')] as HTMLElement[]
    assert.ok(held.some(node => node.getAttribute('style')))
    view.cleanup()
    for (let node of held) assert.equal(node.getAttribute('style') || '', '')
    settle()
    assert.equal(runs.length, 0)
  })

  it('11. the drawer fades the capsule parts and never scales the glass', () => {
    let view = render(header('Receipts'))
    let capsule = rulesFor(view.$('header [data-glass-surface]')!.parentElement!)
    assert.match(capsule, /data-drawer-open="true"[\s\S]*opacity: 0/)
    // A universal child there makes every toggle restyle the whole main column (235 elements, not 111).
    let open = capsule.slice(capsule.indexOf('data-drawer-open'))
    assert.doesNotMatch(open.slice(0, open.indexOf('opacity: 0')), />\s*\*/)
    assert.doesNotMatch(capsule, /scale\(|transform/)
    view.cleanup()
  })

  it('12. the dock dissolve is opaque from the pill bottom down, in one ::before', () => {
    let view = render(<div mix={composerDockStyle} data-empty="false" />)
    let rules = rulesFor(view.$('div')!)
    assert.equal(rules.split('::before').length - 1, 1)
    assert.match(rules, /rgb\(255 255 255 \/ \.5\) 64px calc\(100% - var\(--dock-inset\) - 12px\), var\(--color-oai-bg-primary\) calc\(100% - var\(--dock-inset\)\)/)
    assert.match(rules, /--dock-inset: max\(12px, env\(safe-area-inset-bottom\)\)/)
    assert.match(rules, /padding: 0 0 var\(--dock-inset\)/)
    view.cleanup()
  })

  it('13. a fixed 28px edge fade sits behind the capsule', () => {
    let view = render(header('Receipts'))
    let rules = rulesFor(view.$('header')!)
    let fade = rules.slice(rules.indexOf('::before')).split('}')[0]!
    assert.match(fade, /height: 28px/)
    assert.match(fade, /z-index: -1/)
    assert.match(fade, /pointer-events: none/)
    assert.match(fade, /linear-gradient\(var\(--color-oai-bg-primary\), transparent\)/)
    assert.doesNotMatch(fade, /filter|--chat-dock-depth|mask/)
    view.cleanup()
  })

  it('14. a rename right after a streamed title cancels the first morph and leaves only the last title', async () => {
    for (let started of [true, false]) {
      runs = []; frames = []
      let view = render(header('New chat'))
      let surface = widths(view, 120, 300)
      await view.act(() => view.root.render(header('Ringkas laporan workshop')))
      if (started) settle()
      let first = [...runs]
      assert.equal(first.length, started ? 4 : 0)
      widths(view, 200, 90)
      await view.act(() => view.root.render(header('Workshop')))
      flushFrames()
      assert.equal(view.$('[data-title-prev]')?.textContent, started ? 'Ringkas laporan workshop' : 'New chat', 'fades from what was on screen')
      settle()
      assert.ok(first.every(run => run.cancelled))
      assert.equal(runs.length - first.length, 4, 'only the second morph runs')
      for (let run of runs.slice(first.length)) run.finish()
      assert.equal(view.$('[aria-label="Page title"]')?.textContent, 'Workshop')
      assert.equal(view.$('[data-title-prev]')?.textContent, '')
      for (let node of [surface, ...view.$('header')!.querySelectorAll('span')]) assert.equal(node.getAttribute('style') || '', '')
      view.cleanup()
    }
    reduced = true; runs = []; frames = []
    let view = render(header('New chat'))
    widths(view, 120, 300)
    await view.act(() => view.root.render(header('Ringkas')))
    await view.act(() => view.root.render(header('Workshop')))
    assert.equal(frames.length, 0, 'nothing waits for a frame')
    assert.equal(runs.length, 0)
    assert.equal(view.$('header [data-glass-surface]')!.getAttribute('style') || '', '')
    view.cleanup()
  })

  it('15. the scroll button has one surface that survives show and hide, and holds both states without inline styles', async () => {
    let view = render(dock(false))
    let button = view.$('button')!
    let surface = button.querySelector('[data-glass-surface]')
    for (let visible of [true, false, true]) {
      await view.act(() => view.root.render(dock(visible)))
      assert.equal(button.querySelectorAll('[data-glass-surface].oai-glass[aria-hidden="true"]').length, 1)
      assert.equal(button.querySelector('[data-glass-surface]'), surface)
      assert.equal(button.getAttribute('data-visible'), String(visible))
      assert.equal(button.getAttribute('tabindex'), visible ? '0' : '-1')
      assert.equal(button.getAttribute('aria-hidden'), visible ? null : 'true')
      for (let node of [button, ...button.children]) assert.equal(node.getAttribute('style') || '', '')
    }
    assert.equal(runs.length, 0)
    view.cleanup()
  })

  it('16. the scroll button fades its surface and icon, never itself or an ancestor', () => {
    let view = render(dock(true))
    let button = view.$('button')!
    let rules = rulesFor(button)
    assert.doesNotMatch(ownRules(button), /opacity|filter|mask|will-change/)
    assert.match(rules, /> \*[^{]*\{[^}]*opacity: 0;[^}]*transition: opacity 150ms/)
    assert.match(rules, /data-visible="true"\]\s*> \*[^{]*\{\s*opacity: 1/)
    assert.match(rules, /pointer-events: none/)
    assert.match(rules, /data-visible="true"\][^{]*\{[^}]*pointer-events: auto/)
    assert.doesNotMatch(rulesFor(button.parentElement!), /opacity|filter|mask/)
    view.cleanup()
  })

  it('17. the scroll button glass ignores scroll and casts a shadow from 640px only', () => {
    let view = render(dock(true))
    let css = readFileSync(new URL('../../assets/tailwind.css', import.meta.url), 'utf8')
    assert.doesNotMatch(rulesFor(view.$('button')!), /--chat-|box-shadow|--shadow/)
    assert.doesNotMatch(css, /--chat-glass-|chat-scroll-glass/)
    let lifts = [...css.matchAll(/--oai-glass-lift: /g)]
    assert.equal(lifts.length, 1)
    assert.match(css, /@media \(width >= 640px\) \{\s*\[data-composer\], button\[data-glass\] \{ --oai-glass-lift: /)
    assert.match(rulesFor(view.$('button')!), /@media \(max-width: 767px\)[\s\S]*::after[\s\S]*inset: -4px/)
    view.cleanup()
  })

  it('18. the scroll button presses like send, and motion is only for those who want it', () => {
    let view = render(dock(true))
    let button = view.$('button') as HTMLElement
    for (let [down, up, init] of [
      ['pointerdown', 'pointerup', {}], ['pointerdown', 'pointercancel', {}],
      ['keydown', 'keyup', { key: 'Enter' }], ['keydown', 'keyup', { key: ' ' }],
    ] as const) {
      fire(button, down, init)
      assert.equal(button.dataset.pressed, 'true')
      fire(button, up, init)
      assert.equal(button.dataset.pressed, undefined)
    }
    let rules = rulesFor(button)
    let motion = rules.search(/prefers-reduced-motion: no-preference/)
    assert.ok(motion > 0)
    // Without the preference check there is no transform at all, only the 150ms fade.
    assert.doesNotMatch(rules.slice(0, motion), /transform/)
    assert.match(rules.slice(motion), /data-pressed="true"\][^{]*\{\s*transform: scale\(0\.96\)/)
    let css = readFileSync(new URL('../../assets/tailwind.css', import.meta.url), 'utf8')
    assert.match(css, /button\[data-glass\]\[data-pressed\] > \.oai-glass::after/)
    assert.equal(runs.length, 0)
    view.cleanup()
  })

  it('19. a spring is one native animation per element on a curve computed once', () => {
    let calls: { keyframes: PropertyIndexedKeyframes, options: KeyframeAnimationOptions }[] = []
    let native = { cancelled: 0, onfinish: null as null | (() => void), cancel() { this.cancelled++ } }
    let node = document.createElement('div')
    node.animate = ((keyframes: PropertyIndexedKeyframes, options: KeyframeAnimationOptions) => { calls.push({ keyframes, options }); return native }) as unknown as typeof node.animate
    globals.CSS = { supports: () => true }
    let timing = springTiming({ stiffness: 380, damping: 39 })
    let done = 0
    originalSpring(node, { opacity: [0, 1], transform: ['none', 'scale(2)'] }, timing).then(() => { done++ })
    assert.equal(calls.length, 1)
    assert.match(String(calls[0]!.options.easing), /^linear\(0, .*1\)$/)
    assert.ok(Number(calls[0]!.options.duration) > 200 && Number(calls[0]!.options.duration) < 900)
    native.onfinish!()
    assert.equal(done, 1)
    assert.equal(native.cancelled, 1, 'the filled end pose is dropped')
    globals.CSS = { supports: () => false }
    originalSpring(node, { opacity: [0, 1] }, timing)
    assert.equal(calls[1]!.options.easing, 'cubic-bezier(0.22, 1, 0.36, 1)')
  })

  it('20. trailing icon and pill are glass beside the capsule, press like send, and keep a 44px target', () => {
    for (let icon of ['X', null] as const) {
      let view = render(<ShellMainHeader authenticated glassChrome title="SPJ Review"
        trailingActionHref="/profile" trailingActionLabel="Close" trailingActionIcon={icon} />)
      let link = view.$('header a') as HTMLElement
      assert.equal(link.querySelectorAll('[data-glass-surface].oai-glass[aria-hidden="true"]').length, 1)
      assert.equal(link.closest('[data-glass]'), link)
      assert.equal(link.parentElement!.closest('div[data-glass]'), null, 'no glass on glass')
      let rules = rulesFor(link)
      assert.doesNotMatch(rules, /opacity|filter|mask|box-shadow|border:|background: var/)
      assert.match(rules, /@media \(max-width: 767px\)[\s\S]*::after[\s\S]*inset: -4px/)
      let motion = rules.search(/prefers-reduced-motion: no-preference/)
      assert.ok(motion > 0)
      assert.match(rules.slice(motion), /data-pressed="true"\][^{]*\{\s*transform: scale\(0\.96\)/)
      assert.match(rulesFor(view.$('header')!), /gap: 8px/)
      for (let [down, up] of [['pointerdown', 'pointerup'], ['pointerdown', 'pointercancel']] as const) {
        fire(link, down)
        assert.equal(link.dataset.pressed, 'true')
        fire(link, up)
        assert.equal(link.dataset.pressed, undefined)
      }
      view.cleanup()
    }
    let css = readFileSync(new URL('../../assets/tailwind.css', import.meta.url), 'utf8')
    assert.match(css, /a\[data-glass\]\[data-pressed\] > \.oai-glass::after/)
  })
})
