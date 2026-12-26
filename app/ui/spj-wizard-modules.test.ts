import assert from 'node:assert/strict'
import { it } from 'node:test'
import { manualLine, patchLine } from './spj-wizard-lines.ts'
import { blanksHint } from './spj-wizard-navigation.ts'
import { generateGate } from './spj-wizard-generate.ts'
import { generateWizardOutput, saveWizardDraft, wizardStateFromDraft } from './spj-wizard-save.ts'
import type { SpjDraftSerializable } from './spj-review-panel.tsx'

it('marks OCR rows edited on value changes only and leaves manual rows unmarked', () => {
  const ocr = { source: 'ocr', desc: 'Kertas', qty: 1, unit_price: 500, line_total: 500, spby_index: 0 } as const
  assert.deepEqual(patchLine(ocr, { included: false }), { ...ocr, included: false })
  assert.deepEqual(patchLine(ocr, { desc: 'Kertas A4' }), { ...ocr, desc: 'Kertas A4', ocr_desc: 'Kertas', edited: true })
  assert.equal(patchLine({ ...ocr, ocr_desc: 'Asli' }, { qty: 2 }).ocr_desc, 'Asli')
  assert.equal(patchLine(manualLine(1), { desc: 'Ongkir' }).edited, undefined)
  assert.deepEqual(manualLine(1), { source: 'manual', desc: '', qty: null, unit_price: null, line_total: null, spby_index: 1 })
})

it('words the Lanjut hint from the step that still has blanks', () => {
  assert.equal(blanksHint(1, 2), '2 isian di Konteks belum lengkap')
  assert.equal(blanksHint(2, 0), '')
})

it('gates generation with errors keyed by field and the owning steps', () => {
  const gate = generateGate([{ activity: '', program: '', payee: 'A', purpose: 'B', recipient_nip: '1', date: '2026-01-02' }], [], [], {})
  assert.deepEqual(Object.keys(gate.errors), gate.missing.map(({ id }) => id))
  assert.deepEqual(gate.steps, [1, 2])
})

it('derives wizard state with OCR rows first and keeps receipts out of photo roles', () => {
  const draft = { id: 'd', knowledge_id: 'k', fields: {
    date: '2026-01-02', vendor: 'Toko',
    lines: [{ source: 'manual', desc: 'M' }, { source: 'ocr', desc: 'O1' }, { source: 'ocr', desc: 'O2' }],
    evidence: [{ id: 'r', name: 'nota.jpg', source_role: 'receipt_ocr' }, { id: 'p', name: 'toko.jpg', source_role: 'user_photo' }],
    evidence_roles: { r: 'store_photo', p: 'store_photo' },
  } } as unknown as SpjDraftSerializable
  const state = wizardStateFromDraft(draft)
  assert.deepEqual(state.lines.map((line) => [line.desc, line.ocr_index]), [['O1', 0], ['O2', 1], ['M', undefined]])
  assert.equal(state.roles.r, 'receipt')
  assert.equal(state.roles.p, 'store_photo')
  assert.equal(state.groups.some((group) => group.store_photo === 'r' || group.goods_photo === 'r'), false)
  assert.deepEqual(state.selected, ['r', 'p'])
})

it('explains a confirmed draft in Indonesian when saving or generating again', async () => {
  const original = globalThis.fetch
  globalThis.fetch = (async () => Response.json({ error: 'Draft already confirmed' }, { status: 409 })) as typeof fetch
  try {
    const signal = new AbortController().signal
    const saved = await saveWizardDraft('d1', {}, signal)
    assert.match(String(saved.error), /sudah dikonfirmasi/)
    globalThis.fetch = (async () => Response.json({ detail: 'Draft already confirmed' }, { status: 409 })) as typeof fetch
    assert.match(String((await generateWizardOutput('d1', {}, signal)).error), /sudah dikonfirmasi/)
    globalThis.fetch = (async () => Response.json({ detail: 'Draf sudah berubah. Muat ulang sebelum mengedit.' }, { status: 409 })) as typeof fetch
    assert.equal((await saveWizardDraft('d1', {}, signal)).error, 'Draf sudah berubah. Muat ulang sebelum mengedit.')
  } finally {
    globalThis.fetch = original
  }
})
