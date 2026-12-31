import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { button, change, dom, makeDraft, press, render, routes, SpjDraftStepper, tick } from './spj-stepper-test-harness.tsx'
import type { SpjDraftSerializable } from './spj-review-panel.tsx'
import { serverLineError, withStoreRemoved } from './spj-wizard-stores.ts'
import { wizardStateFromDraft } from './spj-wizard-save.ts'

type Saved = { lines: SpjDraftSerializable['fields']['lines']; additional_spby: unknown[]; photo_groups: { spby_index?: number }[] }

function twoStoreDraft(lines: Record<string, unknown>[] = []) {
  const base = makeDraft()
  return makeDraft({ fields: {
    ...base.fields, additional_spby: [{ payee: 'MR.D.I.Y', date: '2026-11-25' }],
    photo_groups: [{ ...(base.fields.photo_groups as Record<string, unknown>[])[0], spby_index: 0 }, { spby_index: 1, vendor: 'MR.D.I.Y' }],
    lines: [...base.fields.lines!, ...lines],
  } })
}

function spyFocus(t: { after: (fn: () => void) => void }) {
  const seen = { id: '' }
  const real = dom.window.HTMLElement.prototype.focus
  dom.window.HTMLElement.prototype.focus = function (this: HTMLElement) { seen.id = this.id }
  t.after(() => { dom.window.HTMLElement.prototype.focus = real })
  return seen
}

function open(draft: SpjDraftSerializable, t: { after: (fn: () => void) => void }) {
  const view = render(<SpjDraftStepper draft={draft} opener={null} onClose={() => {}} onGenerated={() => {}} />)
  t.after(view.cleanup)
  return view
}

function recordSaves(t: { mock: { method: (...args: never[]) => unknown } }, saved: Saved[], reply: () => Response = () => Response.json({ revision: 'rev-2' })) {
  ;(t.mock.method as unknown as (o: object, k: string, f: unknown) => void)(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) === routes.spj.update.href({ draftId: 'draft-1' })) saved.push(JSON.parse(String(init?.body)))
    return reply()
  })
}

describe('SPJ wizard stores', () => {
  it('adds a store with its own photo group, focuses its name, and stops at 50 stores', async (t) => {
    const saved: Saved[] = []
    recordSaves(t, saved)
    const focused = spyFocus(t)
    const view = open(makeDraft(), t)
    await press(view, 'Lanjut')
    await press(view, '+ Tambah toko')
    await tick()
    assert.ok(view.container.querySelector('#spj-shop-1-name'))
    assert.equal(focused.id, 'spj-shop-1-name')
    assert.equal(saved.at(-1)!.additional_spby.length, 1)
    assert.deepEqual(saved.at(-1)!.photo_groups.map((group) => group.spby_index), [0, 1])

    const full = makeDraft({ fields: { ...makeDraft().fields, additional_spby: Array.from({ length: 49 }, () => ({})) } })
    const capped = open(full, t)
    await press(capped, 'Lanjut')
    assert.equal(button(capped, '+ Tambah toko').disabled, true)
  })

  it('deletes a manual-only store after confirmation and shifts later stores down', async (t) => {
    const saved: Saved[] = []
    recordSaves(t, saved)
    const base = makeDraft()
    const draft = makeDraft({ fields: {
      ...base.fields, additional_spby: [{ payee: 'B' }, { payee: 'C' }],
      photo_groups: [{ spby_index: 0, vendor: 'A' }, { spby_index: 1, vendor: 'B' }, { spby_index: 2, vendor: 'C' }],
      lines: [...base.fields.lines!, { desc: 'Ongkir', qty: 1, unit_price: 500, source: 'manual', spby_index: 1 },
        { desc: 'Map', qty: 1, unit_price: 700, source: 'manual', spby_index: 2 }],
    } })
    const view = open(draft, t)
    await press(view, 'Lanjut')
    const removeButtons = Array.from(view.container.querySelectorAll('button')).filter((item) => item.textContent === 'Hapus toko')
    assert.equal(removeButtons.length, 2) // store 0 holds an OCR row, so it cannot be removed
    removeButtons[0].click()
    await tick()
    view.container.querySelector<HTMLButtonElement>('dialog[aria-label="Hapus toko?"] button:last-of-type')!.click()
    await tick()
    const last = saved.at(-1)!
    assert.deepEqual(last.lines.map((line) => [line.desc, line.spby_index]), [['Kertas A4', 0], ['Map', 1]])
    assert.deepEqual(last.photo_groups.map((group) => group.spby_index), [0, 1])
    assert.equal(last.additional_spby.length, 1)
    assert.deepEqual(withStoreRemoved([{}, {}], [{ spby_index: 0 }, { spby_index: 1 }], [], 1).groups, [{ spby_index: 0 }])
  })

  it('moves a row to another store through its Toko select', async (t) => {
    const saved: Saved[] = []
    recordSaves(t, saved)
    const view = open(twoStoreDraft(), t)
    await press(view, 'Lanjut')
    const select = view.container.querySelector<HTMLSelectElement>('#spj-line-0-store')!
    assert.deepEqual(Array.from(select.options).map((option) => option.textContent), ['Toko Uji', 'MR.D.I.Y'])
    select.options[0].removeAttribute('selected')
    select.options[1].setAttribute('selected', '') // linkedom: value is getter-only
    change(select)
    await tick()
    assert.equal(saved.at(-1)!.lines[0].spby_index, 1)
  })

  it('loads a legacy out-of-range price as blank and blocks saving an invalid value on that row', async (t) => {
    const saved: Saved[] = []
    recordSaves(t, saved)
    const draft = makeDraft()
    draft.fields.lines![0] = { ...draft.fields.lines![0], unit_price: 8122804682 }
    assert.equal(wizardStateFromDraft(draft).lines[0].unit_price, null)
    const focused = spyFocus(t)
    const view = open(draft, t)
    await press(view, 'Lanjut')
    assert.match(view.container.textContent ?? '', /Belum diisi/)
    const price = view.container.querySelector<HTMLInputElement>('#spj-line-0-price')!
    price.value = '1.5'
    change(price, 'input')
    await press(view, 'Simpan')
    assert.equal(saved.length, 0)
    const field = view.container.querySelector<HTMLInputElement>('#spj-line-0-price')!
    assert.equal(field.getAttribute('aria-invalid'), 'true')
    assert.match(field.getAttribute('aria-describedby') ?? '', /spj-line-0-price-error/)
    assert.match(view.container.querySelector('#spj-line-0-price-error')?.textContent ?? '', /Harga satuan harus bilangan bulat/)
    assert.equal(focused.id, 'spj-line-0-price')
    assert.equal(view.container.querySelector('[role="alert"]'), null)
  })

  it('maps a server 422 for a row back to that row input', () => {
    const message = 'Barang 2 (A4 Document Frame): Qty harus berupa bilangan bulat antara 0 dan 1000000, atau kosong.'
    assert.deepEqual(serverLineError(message), { id: 'spj-line-1-qty', message })
    assert.equal(serverLineError('Draft changed'), null)
  })

  it('marks LLM rows until edited and warns when the price is not in the OCR text', async (t) => {
    const draft = twoStoreDraft([{ desc: 'Spanduk', qty: 1, unit_price: 67000, line_total: 67000, spby_index: 1,
      source: 'ocr', origin: 'llm', price_in_text: false }])
    const view = open(draft, t)
    await press(view, 'Lanjut')
    const row = () => view.container.querySelector('#spj-line-1')?.textContent ?? ''
    assert.match(row(), /Disarankan otomatis/)
    assert.match(row(), /Harga tidak ditemukan persis di teks OCR\. Cek nota\./)
    assert.doesNotMatch(view.container.querySelector('#spj-line-0')?.textContent ?? '', /Disarankan otomatis/)
    const desc = view.container.querySelector<HTMLInputElement>('#spj-line-1-description')!
    desc.value = 'Spanduk 1 m'
    change(desc, 'input')
    await tick()
    assert.doesNotMatch(row(), /Disarankan otomatis|Cek nota/)
  })

  it('re-reads the receipts only after confirmation and shows the new store split', async (t) => {
    const calls: string[] = []
    const next = twoStoreDraft([{ desc: 'A4 Document Frame', qty: 14, unit_price: 20000, line_total: 280000, spby_index: 1,
      source: 'ocr', origin: 'llm', price_in_text: true }])
    next.revision = 'rev-3'
    t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(String(input))
      if (String(input) === routes.spj.reextract.href({ draftId: 'draft-1' })) {
        assert.deepEqual(JSON.parse(String(init?.body)), { revision: 'rev-1' })
        return Response.json(next)
      }
      return Response.json({ revision: 'rev-2' })
    })
    const view = open(makeDraft(), t)
    await press(view, 'Lanjut')
    await press(view, 'Baca ulang nota')
    const dialog = view.container.querySelector('dialog[aria-label="Baca ulang nota?"]')!
    assert.match(dialog.textContent ?? '', /Barang hasil OCR dan pembagian toko akan diganti\. Barang manual tetap ada\./)
    assert.deepEqual(calls, [])
    dialog.querySelector<HTMLButtonElement>('button:last-of-type')!.click()
    await tick()
    await tick()
    assert.deepEqual(calls, [routes.spj.reextract.href({ draftId: 'draft-1' })])
    assert.ok(view.container.querySelector('#spj-shop-1-name'))
    assert.match(view.container.textContent ?? '', /Total Rp\s?282\.000/)
    assert.equal(view.container.querySelector('dialog[aria-label="Baca ulang nota?"]'), null)
  })
})

describe('SPJ wizard rules-fallback notice', () => {
  it('names the failure reason only on the store whose receipt used rules, and clears after a good re-read', async (t) => {
    const draft = twoStoreDraft([{ desc: 'Frame', qty: 1, unit_price: 5000, line_total: 5000, spby_index: 1,
      source: 'ocr', origin: 'llm', file_id: 'mrdiy' }])
    draft.fields.lines![0] = { ...draft.fields.lines![0], origin: 'rules' }
    draft.fields.line_proposals = [{ file_id: 'receipt', status: 'rules', reason: 'invalid_json' },
      { file_id: 'mrdiy', status: 'llm' }]
    const next = { ...draft, revision: 'rev-3', fields: { ...draft.fields,
      lines: draft.fields.lines!.map((line) => ({ ...line, origin: 'llm' as const })),
      line_proposals: [{ file_id: 'receipt', status: 'llm' as const }, { file_id: 'mrdiy', status: 'llm' as const }] } }
    t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) =>
      String(input) === routes.spj.reextract.href({ draftId: 'draft-1' }) ? Response.json(next) : Response.json({ revision: 'rev-2' }))
    const view = open(draft, t)
    await press(view, 'Lanjut')
    const notices = [...view.container.querySelectorAll('[data-spj-rules-notice]')]
    assert.equal(notices.length, 1)
    assert.ok(view.container.querySelector('section[aria-labelledby="spj-store-0"] [data-spj-rules-notice] [role="status"]'))
    assert.equal(notices[0].textContent,
      'Nota ini dibaca dengan aturan karena LLM gagal (invalid_json). Periksa barangnya atau klik Baca ulang nota.')

    await press(view, 'Baca ulang nota')
    view.container.querySelector<HTMLButtonElement>('dialog[aria-label="Baca ulang nota?"] button:last-of-type')!.click()
    await tick()
    await tick()
    assert.equal(view.container.querySelector('[data-spj-rules-notice]'), null)
  })
})
