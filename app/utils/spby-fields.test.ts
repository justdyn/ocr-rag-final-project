import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { calendarDate, spbyFields } from './spby-fields.ts'

describe('calendarDate', () => {
  it('passes valid ISO dates through', () => {
    assert.equal(calendarDate('2026-04-06'), '2026-04-06')
    assert.equal(calendarDate(' 2026-04-06 '), '2026-04-06')
  })

  it('converts Indonesian long dates, any case, one or two digit day', () => {
    assert.equal(calendarDate('6 April 2026'), '2026-04-06')
    assert.equal(calendarDate('27 SEPTEMBER 2026'), '2026-09-27')
    assert.equal(calendarDate('1 mei 2026'), '2026-05-01')
  })

  it('rejects impossible, malformed and unknown-month dates', () => {
    assert.equal(calendarDate('2026-02-30'), '')
    assert.equal(calendarDate('31 April 2026'), '')
    assert.equal(calendarDate('0000-01-01'), '')
    assert.equal(calendarDate('6 Smarch 2026'), '')
    assert.equal(calendarDate('06/04/2026'), '')
    assert.equal(calendarDate(''), '')
  })

  it('accepts a leap day only in leap years', () => {
    assert.equal(calendarDate('29 Februari 2028'), '2028-02-29')
    assert.equal(calendarDate('29 Februari 2026'), '')
  })
})

describe('spbyFields', () => {
  it('lists the four required header keys', () => {
    assert.deepEqual(spbyFields.map(([key]) => key), ['date', 'payee', 'purpose', 'recipient_nip'])
  })
})
