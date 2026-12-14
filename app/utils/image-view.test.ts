import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { clampImageZoom, fitImageSize, imageReviewerMenuLabels } from './image-view.ts'

it('numbers each file kind in thread order without revealing filenames', () => {
  assert.deepEqual(imageReviewerMenuLabels([{ kind: 'image' }, { kind: 'xlsx' }, { kind: 'image' }]),
    ['Image 1', 'Spreadsheet 1', 'Image 2'])
})

describe('image reviewer sizing', () => {
  it('clamps and sanitizes zoom', () => {
    assert.equal(clampImageZoom(100), 100)
    assert.equal(clampImageZoom(5), 25)
    assert.equal(clampImageZoom(9999), 400)
    assert.equal(clampImageZoom(Number.NaN), 100)
  })
  it('fits a large image inside the padded box and keeps aspect ratio', () => {
    let size = fitImageSize({ width: 1000, height: 700 }, { width: 2000, height: 1000 }, 100, 50)
    assert.deepEqual(size, { width: 900, height: 450 })
  })
  it('never upscales past natural size at 100%', () => {
    assert.deepEqual(fitImageSize({ width: 1000, height: 800 }, { width: 200, height: 100 }, 100, 0), { width: 200, height: 100 })
  })
  it('applies zoom on top of fit', () => {
    assert.deepEqual(fitImageSize({ width: 1000, height: 700 }, { width: 2000, height: 1000 }, 200, 50), { width: 1800, height: 900 })
  })
  it('returns null until box and natural sizes are known', () => {
    assert.equal(fitImageSize({ width: 0, height: 0 }, { width: 10, height: 10 }, 100), null)
    assert.equal(fitImageSize({ width: 10, height: 10 }, { width: 0, height: 0 }, 100), null)
  })
})
