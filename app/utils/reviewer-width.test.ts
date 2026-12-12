import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clampReviewerWidth, readReviewerWidth } from './reviewer-width.ts'

test('reviewer width preserves chat minimum and clamps as the container shrinks', () => {
  assert.equal(clampReviewerWidth(200, 1180), 420)
  assert.equal(clampReviewerWidth(900, 1180), 724)
  assert.equal(clampReviewerWidth(600, 1010), 554)
  assert.equal(clampReviewerWidth(600, 850), 420)
})

test('reviewer cookie accepts safe integer widths', () => {
  assert.equal(readReviewerWidth('other=1; tensho_reviewer=600'), 600)
  assert.equal(readReviewerWidth('tensho_reviewer=120'), 420)
  for (const value of ['-1', '12px', '5e2', '99999999999999999999']) {
    assert.equal(readReviewerWidth('tensho_reviewer=' + value), undefined)
  }
})
