import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { button, change, confirmationResponse, dom, makeDraft, press, render, routes, spjDetailsFromFields, spjSuggestedSlotsFromFields, SpjDraftStepper, tick } from './spj-stepper-test-harness.tsx'
import type { SpjDraftSerializable } from './spj-review-panel.tsx'

describe('SpjDraftStepper navigation', () => {
  it('keeps every step reachable from the stepper while step 1 is blank', async () => {
    let fields = { ...makeDraft().fields, activity: '', program: '' }
    let view = render(<SpjDraftStepper draft={makeDraft({ fields })} opener={null} onClose={() => {}} onGenerated={() => {}} />)
    let states = () => Array.from(view.container.querySelectorAll('nav li')).map((li) => li.getAttribute('data-state'))
    let stepButton = (n: number) => view.container.querySelector<HTMLButtonElement>(`nav button[data-step="${n}"]`)!
    assert.equal(view.container.querySelectorAll('nav button:not([disabled])').length, 4)
    for (let target of [4, 2, 3, 1]) {
      stepButton(target).click()
      await tick()
      assert.equal(stepButton(target).getAttribute('aria-current'), 'step')
      assert.equal(view.container.querySelectorAll('nav [aria-current="step"]').length, 1)
      assert.ok(view.container.querySelector('[data-step-heading]')?.textContent?.startsWith(['Konteks', 'SPBY', 'Foto', 'Tinjau'][target - 1]))
    }
    assert.deepEqual(states(), ['current', 'upcoming', 'upcoming', 'upcoming'])
    view.cleanup()
  })

  it('moves on with blanks after Lanjut, explains them, and marks the step in the stepper', async () => {
    let view = render(<SpjDraftStepper draft={makeDraft({ fields: { ...makeDraft().fields, activity: '', program: '' } })}
      opener={null} onClose={() => {}} onGenerated={() => {}} />)
    await press(view, 'Lanjut')
    assert.ok(!view.container.querySelector('[data-step-heading]')?.textContent?.startsWith('Tinjau'), 'Ubah left the review step')
    assert.match(view.container.textContent ?? '', /2 isian di Konteks belum lengkap/)
    let first = view.container.querySelector('nav button[data-step="1"]')!
    assert.equal(first.getAttribute('aria-label'), 'Konteks, belum lengkap')
    assert.ok(first.querySelector('[data-step-warning]'))
    assert.equal(view.container.querySelector('#spj-activity-activity-error')?.textContent ?? '', '')
    view.cleanup()

    view = render(<SpjDraftStepper draft={makeDraft()} opener={null} onClose={() => {}} onGenerated={() => {}} />)
    await press(view, 'Lanjut')
    assert.doesNotMatch(view.container.textContent ?? '', /belum lengkap/)
    assert.equal(view.container.querySelectorAll('input[type="number"]').length, 2)
    assert.ok(button(view, '+ Tambah barang'))
    assert.equal(Array.from(view.container.querySelectorAll('button')).some((item) => item.textContent === 'Hapus barang'), false)
    await press(view, 'Lanjut')
    await press(view, 'Lanjut')
    assert.ok(view.container.textContent?.includes('Tinjau'))
    view.cleanup()
  })

  it('shows step focus rings only for keyboard focus and keeps them on the heading text', () => {
    let view = render(<SpjDraftStepper draft={makeDraft()} opener={null} onClose={() => {}} onGenerated={() => {}} />)
    let heading = view.container.querySelector('[data-step-heading]')!
    assert.equal(heading.getAttribute('tabindex'), '-1')
    let classes = heading.className.split(/\s+/)
    assert.ok(classes.includes('w-fit'))
    assert.ok(classes.some((name) => name.startsWith('focus-visible:outline')))
    assert.equal(classes.some((name) => /^focus:/.test(name) || name === 'w-full' || name === 'block'), false)
    view.cleanup()
  })

  it('blocks Buat draft with the missing list, and Ubah focuses the first invalid field with its error', async (t) => {
    const draft = makeDraft()
    draft.fields.activity = ''
    draft.fields.program = ''
    const calls: string[] = []
    const originalFetch = globalThis.fetch
    globalThis.fetch = async (input) => { calls.push(String(input)); return Response.json({}) }
    t.after(() => { globalThis.fetch = originalFetch })
    const view = render(<SpjDraftStepper draft={draft} opener={null} onClose={() => {}} onGenerated={() => {}} />)
    t.after(view.cleanup)
    view.container.querySelector<HTMLButtonElement>('nav button[data-step="4"]')!.click()
    await tick()
    button(view, 'Buat draft').click()
    await tick()
    assert.equal(calls.some((url) => url.includes('confirm') || url.includes('preview')), false)
    const list = view.container.querySelector('#spj-missing')!
    assert.match(list.textContent ?? '', /Lengkapi 2 isian/)
    assert.match(list.textContent ?? '', /Nama kegiatan wajib diisi/)
    assert.equal(view.container.querySelector('nav button[data-step="1"]')?.getAttribute('aria-label'), 'Konteks, belum lengkap')
    let focused = ''
    const realFocus = dom.window.HTMLElement.prototype.focus
    dom.window.HTMLElement.prototype.focus = function (this: HTMLElement) { focused = this.id }
    t.after(() => { dom.window.HTMLElement.prototype.focus = realFocus })
    list.querySelector('button')!.click()
    await tick()
    await tick()
    const first = view.container.querySelector<HTMLInputElement>('#spj-activity-activity')!
    assert.equal(focused, 'spj-activity-activity')
    assert.equal(first.getAttribute('aria-invalid'), 'true')
    assert.match(view.container.querySelector('#' + first.getAttribute('aria-describedby'))?.textContent ?? '', /Nama kegiatan wajib diisi/)
    assert.match(view.container.querySelector('a[href]')?.className ?? '', /min-h-11/)
  })

})

describe('SpjDraftStepper confirmed draft', () => {
  it('opens read-only: banner, every control inside a disabled fieldset, no saves, steps still reachable', async (t) => {
    let calls: string[] = []
    const originalFetch = globalThis.fetch
    globalThis.fetch = async (input) => { calls.push(String(input)); return Response.json({}) }
    t.after(() => { globalThis.fetch = originalFetch })
    let view = render(<SpjDraftStepper draft={makeDraft({ confirmed: true })} opener={null} onClose={() => {}} onGenerated={() => {}} />)
    let body = () => view.container.querySelector('[data-spj-body]')!
    assert.equal(body().getAttribute('data-readonly'), '')
    assert.match(body().textContent ?? '', /Draft sudah dikonfirmasi dan dikunci/)
    for (let target of [1, 2, 3, 4]) {
      view.container.querySelector<HTMLButtonElement>(`nav button[data-step="${target}"]`)!.click()
      await tick()
      assert.ok(view.container.querySelector('[data-step-heading]')?.textContent?.startsWith(['Konteks', 'SPBY', 'Foto', 'Tinjau'][target - 1]))
      let fieldset = body().querySelector('fieldset')!
      assert.ok(fieldset.hasAttribute('disabled') && fieldset.getAttribute('aria-disabled') === 'true')
      let controls = Array.from(body().querySelectorAll('input, textarea, select, button'))
        .filter((control) => !['Lihat hasil', 'Ubah'].includes(control.textContent?.trim() ?? ''))
      if (target < 4) assert.ok(controls.length, `step ${target} renders controls`)
      for (let control of controls) assert.ok(fieldset.contains(control), `${control.outerHTML.slice(0, 60)} is disabled by the fieldset`)
      let input = body().querySelector('input, textarea')
      input?.dispatchEvent(new dom.window.Event('focusout', { bubbles: true }))
      await tick()
    }
    // "Ubah" is navigation: enabled on a confirmed draft and jumps to the (disabled) field's step.
    let ubah = Array.from(body().querySelectorAll('button')).filter((item) => item.textContent?.trim() === 'Ubah')
    assert.ok(ubah.length && ubah.every((item) => !item.closest('fieldset[disabled]') && !item.disabled))
    ubah[0].click()
    await tick()
    assert.ok(!view.container.querySelector('[data-step-heading]')?.textContent?.startsWith('Tinjau'), 'Ubah left the review step')
    let footer = Array.from(view.container.querySelectorAll('footer button')).map((item) => item.textContent?.trim())
    assert.deepEqual(footer, ['Tutup'])
    assert.deepEqual(calls, [], 'no save request on step change or blur')
    view.cleanup()
  })
})
