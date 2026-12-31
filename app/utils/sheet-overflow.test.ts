import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { PreviewCell } from './file-preview-types.ts'
import { overflowExtent } from './sheet-overflow.ts'
import { emptyCell, mergeLookup, prefix } from './sheet-window.ts'

const PADDING = 4
const text = (c: number, v: string, more: Partial<PreviewCell> = {}): PreviewCell => ({ ...emptyCell(1, c), v, t: 's', ...more })
// Columns A..G: 100, 100, 66, 134, 32, 148, 131
const colOffsets = prefix([100, 100, 66, 134, 32, 148, 131])
const extent = (source: PreviewCell, glyphs: number, others: PreviewCell[] = [], merges: string[] = []) => overflowExtent(source, {
  cells: new Map([source, ...others].map((cell) => [`${cell.r}:${cell.c}`, cell])), merges: mergeLookup(merges).lookup, colOffsets, zoom: 100,
}, () => glyphs)

describe('sheet overflow', () => {
  it('keeps text that fits inside its own cell', () => {
    assert.equal(extent(text(5, ':', { align: 'center' }), 6), null)
  })
  it('spills centred text by equal pixels around its own cell, whatever the neighbour widths', () => {
    assert.deepEqual(extent(text(6, 'date', { align: 'center' }), 160 - PADDING), { leftPx: 6, rightPx: 6, clipLeft: 0, clipRight: 0 })
    assert.deepEqual(extent(text(6, 'date', { align: 'center' }), 200 - PADDING), { leftPx: 26, rightPx: 26, clipLeft: 0, clipRight: 0 })
  })
  it('clips a blocked side and leaves the text centred', () => {
    assert.deepEqual(extent(text(6, 'date', { align: 'center' }), 200 - PADDING, [text(5, 'x')]), { leftPx: 26, rightPx: 26, clipLeft: 26, clipRight: 0 })
  })
  it('spills left text right and right text left, up to the first value', () => {
    assert.deepEqual(extent(text(2, 'label'), 400 - PADDING), { leftPx: 0, rightPx: 300, clipLeft: 0, clipRight: 0 })
    assert.deepEqual(extent(text(2, 'label'), 400 - PADDING, [text(4, '9', { t: 'n' })]), { leftPx: 0, rightPx: 300, clipLeft: 0, clipRight: 234 })
    assert.deepEqual(extent(text(2, 'label', { align: 'right' }), 150 - PADDING), { leftPx: 50, rightPx: 0, clipLeft: 0, clipRight: 0 })
  })
  it('stops at merges and blank formulas but passes styled empty cells', () => {
    assert.equal(extent(text(2, 'label'), 400 - PADDING, [], ['C1:D1'])?.clipRight, 300)
    assert.equal(extent(text(2, 'label'), 400 - PADDING, [{ ...emptyCell(1, 3), v: '', f: '=""' }])?.clipRight, 300)
    assert.equal(extent(text(2, 'label'), 400 - PADDING, [{ ...emptyCell(1, 3), v: '' }])?.clipRight, 0)
  })
  it('counts indent as part of the needed width', () => {
    assert.equal(extent(text(2, 'label', { indent: 2 }), 100 - PADDING)?.rightPx, 18)
  })
  it('never spills wrapped, shrunk, merged, hidden or non-text cells', () => {
    assert.equal(extent(text(2, 'label', { wrap: true }), 400), null)
    assert.equal(extent(text(2, 'label', { shrink: true }), 400), null)
    assert.equal(extent(text(2, 'label'), 400, [], ['B1:C1']), null)
    for (let t of ['n', 'd', 'b', 'e'] as const) assert.equal(extent(text(2, 'value', { t }), 400), null)
    let hidden = text(2, 'label')
    assert.equal(overflowExtent(hidden, { cells: new Map([['1:2', hidden]]), merges: new Map(), colOffsets: prefix([100, 0, 100]), zoom: 100 }, () => 400), null)
  })
})
