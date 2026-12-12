import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reviewerAnimation } from './reviewer-motion.ts'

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
