import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { clampCardOffset, positionCard } from './floating-position.ts'

describe('floating chat position', () => {
  const bounds = { left: 100, top: 50, width: 900, height: 700 }
  const card = { left: 300, top: 300, width: 600, height: 400 }
  it('clamps to keep a 48px header inside toolbar and tab bounds', () => {
    assert.deepEqual(clampCardOffset({ x: -900, y: -900 }, card, bounds), { x: -752, y: -154 })
    assert.deepEqual(clampCardOffset({ x: 900, y: 900 }, card, bounds), { x: 652, y: -6 })
  })
  it('places card in requested corner within reviewer bounds', () => {
    assert.deepEqual(positionCard('bottom-left', card, bounds), { x: -184, y: -6 })
    assert.deepEqual(positionCard('bottom-right', card, bounds), { x: 84, y: -6 })
    assert.deepEqual(positionCard('top-center', card, bounds), { x: -50, y: -154 })
  })
  it('uses measured chrome for both the clamp and position menu', () => {
    assert.deepEqual(positionCard('top-center', card, bounds, 56, 12), { x: -50, y: -194 })
    assert.deepEqual(positionCard('bottom-center', card, bounds, 56, 12), { x: -50, y: 38 })
  })
})
