import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { scrollCellIntoView } from './sheet-scroll.ts'

const scroller = (scrollLeft: number, scrollTop: number) => ({ scrollLeft, scrollTop, clientWidth: 400, clientHeight: 224 })

describe('scrollCellIntoView', () => {
  it('leaves a fully visible cell alone', () => {
    let view = scroller(100, 100)
    scrollCellIntoView(view, { left: 200, top: 150, width: 64, height: 20 }, 40, 24)
    assert.deepEqual([view.scrollLeft, view.scrollTop], [100, 100])
  })
  it('clears the sticky headers when moving up or left', () => {
    let view = scroller(100, 100)
    scrollCellIntoView(view, { left: 104, top: 104, width: 64, height: 20 }, 40, 24)
    assert.deepEqual([view.scrollLeft, view.scrollTop], [64, 80])
  })
  it('reveals the far edge when moving down or right', () => {
    let view = scroller(0, 0)
    scrollCellIntoView(view, { left: 380, top: 220, width: 64, height: 20 }, 40, 24)
    assert.deepEqual([view.scrollLeft, view.scrollTop], [44, 16])
  })
  it('aligns a cell larger than the viewport to its start', () => {
    let view = scroller(0, 0)
    scrollCellIntoView(view, { left: 104, top: 24, width: 900, height: 20 }, 40, 24)
    assert.deepEqual([view.scrollLeft, view.scrollTop], [64, 0])
  })
})
