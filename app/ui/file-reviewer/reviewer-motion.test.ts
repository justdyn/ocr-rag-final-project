import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseTracks, reviewerAnimation, reviewerTracksAnimation, trackAt } from './reviewer-motion.ts'

test('parseTracks reads two resolved pixel columns and rejects anything else', () => {
  assert.deepEqual(parseTracks('456px 800.5px'), [456, 800.5])
  assert.equal(parseTracks('0px'), null)
  assert.equal(parseTracks('auto auto'), null)
  assert.equal(parseTracks('1px 2px 3px'), null)
})

test('trackAt interpolates both columns and hits the endpoints', () => {
  assert.deepEqual(trackAt([456, 800], [0, 1256], 0), [456, 800])
  assert.deepEqual(trackAt([456, 800], [0, 1256], 0.5), [228, 1028])
  assert.deepEqual(trackAt([456, 800], [0, 1256], 1), [0, 1256])
})

test('track animation does nothing when reduced motion is on or the tracks are equal', async () => {
  const writes: string[] = []
  const host = { style: { removeProperty: () => {}, set gridTemplateColumns(value: string) { writes.push(value) } } } as unknown as HTMLElement
  const { window } = globalThis
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { matchMedia: () => ({ matches: true }) } })
  try {
    await reviewerTracksAnimation(host, [456, 800], [0, 1256], 0.3, new AbortController().signal)
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { matchMedia: () => ({ matches: false }) } })
    await reviewerTracksAnimation(host, [456, 800], [456, 800], 0.3, new AbortController().signal)
    const aborted = new AbortController(); aborted.abort()
    await reviewerTracksAnimation(host, [456, 800], [0, 1256], 0.3, aborted.signal)
    assert.deepEqual(writes, [])
  } finally {
    if (window) Object.defineProperty(globalThis, 'window', { configurable: true, value: window })
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

test('reviewer reduced-motion path skips animation without writing styles', async () => {
  const element = { style: {} } as HTMLElement
  const { window } = globalThis
  Object.defineProperty(globalThis, 'window', {
    configurable: true, value: { matchMedia: () => ({ matches: true }) },
  })
  try {
    await reviewerAnimation(element, { transform: ['translateX(100%)', 'translateX(0)'] }, 0.28, new AbortController().signal)
    assert.deepEqual(element.style, {})
  } finally {
    if (window) Object.defineProperty(globalThis, 'window', { configurable: true, value: window })
    else Reflect.deleteProperty(globalThis, 'window')
  }
})
