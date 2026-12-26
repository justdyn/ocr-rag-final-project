import assert from 'node:assert/strict'
import { it } from 'node:test'
import { wizardErrors, wizardMissing } from './spj-wizard-errors.ts'

it('orders SPBY errors by store and visual field order', () => {
  const filled = { date: '2026-12-17', payee: 'A', purpose: 'B', recipient_nip: '1' }
  const errors = wizardErrors(2, [filled, { ...filled, date: '', recipient_nip: '' }], [], [], {})
  assert.deepEqual(Object.keys(errors), ['spj-store-0-items', 'spj-shop-1-date', 'spj-shop-1-recipient_nip', 'spj-store-1-items'])
})

it('lists missing fields from every step with the step that owns them', () => {
  const missing = wizardMissing([{ activity: '', program: 'SI', date: '2026-12-17', payee: 'A', purpose: 'B', recipient_nip: '1' }], [], [], {})
  assert.deepEqual(missing.map(({ id, step }) => [id, step]), [['spj-activity-activity', 1], ['spj-store-0-items', 2]])
})
