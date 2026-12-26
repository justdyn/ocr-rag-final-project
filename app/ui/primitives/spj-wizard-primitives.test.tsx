import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseHTML } from 'linkedom'
import type { RemixNode } from 'remix/component'

const dom = parseHTML('<!doctype html><html><body></body></html>')
const globals = globalThis as Record<string, unknown>
for (const key of ['document', 'window', 'HTMLElement', 'Element', 'Node', 'NodeList', 'Text', 'Comment',
  'DocumentFragment', 'CharacterData', 'CSSStyleDeclaration', 'MutationObserver', 'customElements',
  'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  const value = (dom as unknown as Record<string, unknown>)[key]
  if (value !== undefined) globals[key] = value
}
globals.ErrorEvent = class extends Event {
  error: unknown
  constructor(type: string, init: { error?: unknown } = {}) { super(type); this.error = init.error }
}
class FakeCSSStyleSheet {
  cssRules: { cssText: string }[] = []
  insertRule(rule: string, index = 0) { this.cssRules.splice(index, 0, { cssText: rule }); return index }
  deleteRule(index: number) { this.cssRules.splice(index, 1) }
}
globals.CSSStyleSheet = FakeCSSStyleSheet
;(dom.document as unknown as { adoptedStyleSheets: unknown[] }).adoptedStyleSheets = []
Object.assign(dom.window.HTMLElement.prototype, {
  showModal(this: HTMLElement) { this.setAttribute('open', '') },
  close(this: HTMLElement) { this.removeAttribute('open') },
})
;(dom.window as unknown as { matchMedia: () => { matches: boolean } }).matchMedia = () => ({ matches: true })

const { render } = await import('remix/component/test')
const { DatePicker, calendarMove } = await import('./date-picker.tsx')
const { ConfirmDialog } = await import('./confirm-dialog.tsx')
const { PhotoUpload } = await import('./photo-upload.tsx')
const { wizardMotion } = await import('../spj-wizard-motion.ts')

async function tick() { await new Promise<void>((resolve) => setImmediate(resolve)) }
async function renderNode(node: RemixNode) { return render(node) }

describe('SPJ wizard primitives', () => {
  it('settles immediately for reduced motion without leaving inline animation styles', () => {
    const element = document.createElement('div')
    let finished = 0
    wizardMotion(element, { opacity: ['0', '1'], transform: ['translateX(8px)', 'none'] }, () => finished++)
    assert.equal(finished, 1)
    assert.equal(element.style.getPropertyValue('opacity'), '')
    assert.equal(element.style.getPropertyValue('transform'), '')
    assert.equal(element.style.getPropertyValue('will-change'), '')
  })

  it('reads the reduced-motion preference on every call, not once at import', () => {
    const previous = window.matchMedia
    let reads = 0
    window.matchMedia = (() => { reads++; return { matches: true } }) as unknown as typeof window.matchMedia
    try {
      wizardMotion(document.createElement('div'), { opacity: ['0', '1'] })
      wizardMotion(document.createElement('div'), { opacity: ['0', '1'] })
    } finally { window.matchMedia = previous }
    assert.equal(reads, 2)
  })

  it('sizes the mobile sheet from both edges without viewport units', async (t) => {
    const view = await renderNode(<DatePicker id="date" value="2026-09-25" onSelect={() => {}} />)
    t.after(view.cleanup)
    const sheet = view.container.querySelector('dialog')!.className
    assert.match(sheet, /inset-x-0.*box-border.*w-auto.*max-w-none/)
    assert.doesNotMatch(sheet, /\dvw|vw\]|100vw/)
    view.container.querySelector<HTMLButtonElement>('#date')!.click()
    await tick()
    assert.match(view.container.querySelector('[role=row]')!.className, /grid-cols-\[repeat\(7,minmax\(0,1fr\)\)\]/)
  })

  it('formats Indonesian dates, navigates with calendar keys, selects ISO, and closes on Escape', async (t) => {
    let value = ''
    const view = await renderNode(<DatePicker id="date" value="2026-09-25" onSelect={(next) => { value = next }} />)
    t.after(view.cleanup)
    const trigger = view.container.querySelector<HTMLButtonElement>('#date')!
    const focus = t.mock.method(trigger, 'focus')
    assert.match(trigger.textContent ?? '', /25 September 2026/)
    trigger.click()
    await tick()
    const dialog = view.container.querySelector<HTMLDialogElement>('dialog[aria-label="Pilih tanggal SPBY"]')!
    assert.equal(dialog.getAttribute('open'), '')
    assert.match(dialog.className, /w-auto/)
    assert.match(dialog.className, /\bmax-w-none\b/)
    assert.match(dialog.querySelector('[role="row"]')?.textContent ?? '', /^Sen/)
    let active = dialog.querySelector<HTMLButtonElement>('[data-day][data-active]')!
    const move = new dom.window.Event('keydown', { bubbles: true, cancelable: true })
    Object.defineProperty(move, 'key', { value: 'ArrowRight' })
    active.dispatchEvent(move)
    await tick()
    active = dialog.querySelector<HTMLButtonElement>('[data-day][data-active]')!
    assert.equal(active.textContent, '26')
    const enter = new dom.window.Event('keydown', { bubbles: true, cancelable: true })
    Object.defineProperty(enter, 'key', { value: 'Enter' })
    active.dispatchEvent(enter)
    active.click()
    await tick()
    assert.equal(value, '2026-09-26')
    assert.equal(focus.mock.callCount(), 1)
    trigger.click()
    await tick()
    const escape = new dom.window.Event('cancel', { cancelable: true })
    dialog.dispatchEvent(escape)
    assert.equal(escape.defaultPrevented, true)
    assert.equal(focus.mock.callCount(), 2)
    assert.equal(calendarMove(new Date('2026-09-26T00:00:00Z'), 'Home')?.toISOString().slice(0, 10), '2026-09-21')
    assert.equal(calendarMove(new Date('2026-09-26T00:00:00Z'), 'End')?.toISOString().slice(0, 10), '2026-09-27')
    assert.equal(calendarMove(new Date('2026-09-26T00:00:00Z'), 'PageUp')?.toISOString().slice(0, 10), '2026-08-26')
  })

  it('defaults destructive confirmation to Batal, cancels on Escape, and returns focus', async (t) => {
    const trigger = document.createElement('button')
    const focus = t.mock.method(trigger, 'focus')
    let confirmed = 0
    let dismissed = 0
    const view = await renderNode(<ConfirmDialog title="Hapus barang?" description="Barang dihapus dari draft."
      trigger={trigger} confirm={() => { confirmed++ }} dismiss={() => { dismissed++ }} />)
    t.after(view.cleanup)
    const dialog = view.container.querySelector<HTMLDialogElement>('dialog[aria-label="Hapus barang?"]')!
    assert.equal(dialog.querySelector('button')?.textContent, 'Batal')
    assert.match(dialog.querySelector<HTMLButtonElement>('button:last-child')?.className ?? '', /bg-oai-accent-red/)
    const tab = new dom.window.Event('keydown', { bubbles: true, cancelable: true })
    Object.defineProperties(tab, { key: { value: 'Tab' }, shiftKey: { value: true } })
    dialog.dispatchEvent(tab)
    assert.equal(tab.defaultPrevented, true)
    const escape = new dom.window.Event('cancel', { cancelable: true })
    dialog.dispatchEvent(escape)
    assert.equal(escape.defaultPrevented, true)
    assert.equal(confirmed, 0)
    assert.equal(dismissed, 1)
    assert.equal(focus.mock.callCount(), 1)
  })

  it('uploads a dropped photo with visible progress and exposes a labelled remove control', async (t) => {
    const create = t.mock.method(URL, 'createObjectURL', () => 'blob:preview')
    const revoke = t.mock.method(URL, 'revokeObjectURL', () => {})
    let uploaded: File | undefined
    let progressDone = () => {}
    const file = new File(['photo'], 'store.jpg', { type: 'image/jpeg' })
    const view = await renderNode(<PhotoUpload id="store" label="Foto toko" disabled={false}
      upload={(next, progress) => new Promise<void>((resolve) => {
        uploaded = next
        progress(0.5)
        progressDone = resolve
      })} remove={() => {}} />)
    t.after(view.cleanup)
    const zone = view.container.querySelector<HTMLButtonElement>('[aria-label="Unggah foto toko"]')!
    zone.dispatchEvent(new dom.window.Event('dragenter', { bubbles: true, cancelable: true }))
    await tick()
    assert.equal(zone.hasAttribute('data-dragging'), true)
    zone.dispatchEvent(new dom.window.Event('dragleave', { bubbles: true }))
    await tick()
    assert.equal(zone.hasAttribute('data-dragging'), false)
    zone.dispatchEvent(new dom.window.Event('dragenter', { bubbles: true, cancelable: true }))
    const drop = new dom.window.Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [file] } })
    zone.dispatchEvent(drop)
    await tick()
    assert.equal(uploaded, file)
    assert.equal(view.container.querySelector('progress')?.getAttribute('value'), '0.5')
    progressDone()
    await tick()
    assert.equal(view.container.querySelector('progress'), null)
    assert.equal(create.mock.callCount(), 1)
    assert.equal(revoke.mock.callCount(), 1)
    view.cleanup()
    const removed: HTMLElement[] = []
    const uploadedView = await renderNode(<PhotoUpload id="store" label="Foto toko" disabled={false}
      photo={{ name: 'store.jpg', url: '/store.jpg' }} upload={async () => {}} remove={(button) => removed.push(button)} />)
    t.after(uploadedView.cleanup)
    const remove = uploadedView.container.querySelector<HTMLButtonElement>('[aria-label="Hapus foto toko"]')!
    assert.match(remove.className, /text-oai-danger hover:bg-oai-danger\/10 hover:text-oai-danger/)
    remove.click()
    assert.equal(removed.length, 1)
  })
})
