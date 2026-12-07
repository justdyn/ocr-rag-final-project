import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { formatCurrency } from './format-currency.ts'

const norm = (text: string) => text.replace(/\s/g, ' ')

describe('formatCurrency', () => {
  it('formats rupiah without decimals using id-ID grouping', () => {
    let out = norm(formatCurrency(373200, 'IDR'))
    assert.match(out, /^Rp ?373\.200$/)
    assert.match(norm(formatCurrency(0, 'IDR')), /^Rp ?0$/)
  })

  it('rounds fractions away', () => {
    assert.match(norm(formatCurrency(1234.6, 'IDR')), /^Rp ?1\.235$/)
  })

  it('falls back to "CODE amount" for an invalid currency code', () => {
    assert.equal(formatCurrency(1500, 'not-a-code'), `not-a-code ${(1500).toLocaleString('id-ID')}`)
  })
})
