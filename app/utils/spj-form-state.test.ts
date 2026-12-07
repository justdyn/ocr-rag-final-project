import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  buildSavePayload, computeLocalTotal, findIncompleteSpby, findSpbyWithoutTransactions, isLineIncluded, validateSpjStep, withLineChange,
} from './spj-form-state.ts'

const lines = [
  { desc: 'a', qty: 2, unit_price: 1000, line_total: 2000, file_id: 'f1', spby_index: 0 },
  { desc: 'b', qty: 3, unit_price: 500, line_total: 1500, file_id: 'f2', spby_index: 1 },
  { desc: 'c', qty: 1, unit_price: 700, line_total: 700, included: false },
]

describe('isLineIncluded / computeLocalTotal', () => {
  it('skips excluded lines and, in package mode, deselected evidence', () => {
    assert.equal(isLineIncluded(lines[2], true, ['f1', 'f2']), false)
    assert.equal(isLineIncluded(lines[1], true, ['f1']), false)
    assert.equal(isLineIncluded(lines[1], false, ['f1']), true)
    assert.equal(computeLocalTotal(lines, true, ['f1', 'f2']), 3500)
    assert.equal(computeLocalTotal(lines, true, ['f1']), 2000)
  })

  it('treats missing qty/price as zero', () => {
    assert.equal(computeLocalTotal([{}, { qty: 4 }], false, []), 0)
  })
})

describe('withLineChange', () => {
  it('changes only the target line and does not mutate', () => {
    let next = withLineChange(lines, 0, { spby_index: 1 })
    assert.equal(next[0].spby_index, 1)
    assert.equal(next[1], lines[1])
    assert.equal(lines[0].spby_index, 0)
  })
})

describe('preview validation', () => {
  const ok = { date: '2026-04-06', payee: 'A', purpose: 'B', recipient_nip: 'C' }

  it('finds the first SPBY with a blank required field', () => {
    assert.equal(findIncompleteSpby([ok, { ...ok, payee: '  ' }]), 1)
    assert.equal(findIncompleteSpby([ok]), -1)
  })

  it('finds the first SPBY without an included transaction', () => {
    assert.equal(findSpbyWithoutTransactions([ok, ok], lines, true, ['f1', 'f2']), -1)
    assert.equal(findSpbyWithoutTransactions([ok, ok], lines, true, ['f1']), 1)
    assert.equal(findSpbyWithoutTransactions([ok, ok, ok], lines, false, []), 2)
  })
})

describe('buildSavePayload', () => {
  const documents = [{ date: 'd0' }, { date: 'd1' }, { date: 'd2' }]
  const input = {
    lines, revision: 'rev1', documents, selected: ['f1'], roles: { f1: 'store_photo' },
    groups: [{ vendor: 'v' }], notes: { f1: 'catatan' },
  }

  // The original inline expression from spj-review-panel.tsx, kept as the oracle.
  function legacy(isPackage: boolean) {
    return isPackage
      ? { lines, revision: input.revision, details: documents[0], additional_spby: documents.slice(1),
          evidence_ids: input.selected, evidence_roles: input.roles, photo_groups: input.groups, evidence_notes: input.notes }
      : { lines }
  }

  it('package drafts send the whole form, identical to the old output', () => {
    assert.deepEqual(buildSavePayload({ ...input, isPackage: true }), legacy(true))
  })

  it('plain drafts send only lines, identical to the old output', () => {
    assert.deepEqual(buildSavePayload({ ...input, isPackage: false }), legacy(false))
  })
})

describe('validateSpjStep', () => {
  const details = [{ activity: 'Surat', program: 'Sistem Informasi', date: '2026-04-06', payee: 'A', purpose: 'B', recipient_nip: 'C' }]
  it('validates activity, required SPBY fields, transaction, and photo assignments by step', () => {
    assert.match(validateSpjStep(1, [{ activity: '', program: '' }], [], [], {})!, /nama kegiatan/)
    assert.match(validateSpjStep(2, [{ ...details[0], payee: '' }], [], [], {})!, /SPBY 1/)
    assert.match(validateSpjStep(2, details, [], [], {})!, /transaksi/)
    assert.match(validateSpjStep(3, details, [], [{}], {})!, /foto toko/)
    assert.equal(validateSpjStep(3, details, [], [{ store_photo: 'f1', goods_photo: 'f2' }], { f1: 'store_photo', f2: 'goods_photo' }), null)
  })
})
