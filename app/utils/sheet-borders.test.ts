import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { CellBorder, PreviewCell } from './file-preview-types.ts'
import { borderCss, openBoundaries, resolveEdges } from './sheet-borders.ts'
import { columnName, emptyCell, mergeLookup } from './sheet-window.ts'

const side = (s: string, c = '#000000') => ({ s, c })
const grid = (cells: Record<string, CellBorder>) => new Map(Object.entries(cells).map(([key, border]) => {
  let [r, c] = key.split(':').map(Number)
  return [key, { ...emptyCell(r!, c!), border }] as [string, PreviewCell]
}))
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

describe('sheet borders', () => {
  it('takes a merge perimeter from its perimeter cells and never draws inside it', () => {
    let medium = side('medium'), thin = side('thin'), cells: Record<string, CellBorder> = {}
    for (let r of range(2, 38)) { cells[`${r}:2`] = { l: medium }; cells[`${r}:13`] = { r: medium } }
    for (let c of range(2, 13)) cells[`8:${c}`] = { ...cells[`8:${c}`], t: thin }
    cells['8:2'] = { ...cells['8:2'], r: thin }
    let merges = mergeLookup([2, 3, 5, 8, 10, 25, 26].map((r) => `B${r}:M${r}`)).lookup
    let edges = resolveEdges(grid(cells), merges, range(1, 40), range(1, 15))
    let at = (name: 'right' | 'bottom', r: number, c: number) => edges.find((edge) => edge.side === name && edge.r === r && edge.c === c)
    for (let r of range(2, 38)) {
      assert.equal(at('right', r, 13)?.style, 'medium', `right edge of row ${r}`)
      assert.equal(at('right', r, 1)?.style, 'medium', `left edge of row ${r}`)
    }
    for (let c of range(2, 13)) assert.equal(at('bottom', 7, c)?.style, 'thin', `top edge at ${columnName(c)}8`)
    for (let c of range(2, 12)) assert.equal(at('right', 8, c), undefined, `interior edge at ${columnName(c)}8`)
  })

  it('draws one edge per boundary: heavier side wins, ties keep the right or lower cell', () => {
    let resolve = (first: CellBorder, second: CellBorder, key: string) => resolveEdges(grid({ '1:1': first, [key]: second }), new Map(), [1, 2], [1, 2])
      .filter((edge) => edge.r === 1 && edge.c === 1)
    assert.deepEqual(resolve({ b: side('thin', '#FF0000') }, { t: side('thin', '#0000FF') }, '2:1'), [{ r: 1, c: 1, side: 'bottom', nextR: 2, nextC: 1, style: 'thin', color: '#0000FF' }])
    assert.equal(resolve({ r: side('medium') }, { l: side('dashed') }, '1:2')[0]?.style, 'medium')
    assert.equal(resolve({ r: side('hair') }, { l: side('dotted') }, '1:2')[0]?.style, 'dotted')
    assert.equal(resolve({ r: side('thick') }, { l: side('double') }, '1:2')[0]?.style, 'thick')
  })

  it('joins visible neighbours across hidden columns', () => {
    let edges = resolveEdges(grid({ '1:1': { r: side('thin') }, '1:2': { l: side('thick'), r: side('thick') } }), new Map(), [1], [1, 3])
    assert.deepEqual(edges.map((edge) => [edge.side, edge.c, edge.style]), [['right', 1, 'thin']])
  })

  it('maps every Excel style to its stroke', () => {
    let stroke = (style: string) => Object.values(borderCss(style)).join(' ')
    assert.equal(stroke('hair'), '1 solid 0.5')
    assert.equal(stroke('thin'), '1 solid 1')
    assert.equal(stroke('medium'), '2 solid 1')
    assert.equal(stroke('thick'), '3 solid 1')
    assert.equal(stroke('double'), '3 double 1')
    assert.equal(stroke('dotted'), '1 dotted 1')
    for (let style of ['dashed', 'dashDot', 'dashDotDot']) assert.equal(stroke(style), '1 dashed 1')
    for (let style of ['mediumDashed', 'mediumDashDot', 'mediumDashDotDot', 'slantDashDot']) assert.equal(stroke(style), '2 dashed 1')
  })

  it('keeps gridlines out of merges, fills and drawn edges', () => {
    let cells = grid({ '1:1': { b: side('thin') } })
    cells.set('3:3', { ...emptyCell(3, 3), fill: '#FFFF00' })
    let merges = mergeLookup(['A2:B2']).lookup, rows = [1, 2, 3], cols = [1, 2, 3]
    let open = openBoundaries(cells, merges, rows, cols, resolveEdges(cells, merges, rows, cols)).map((line) => `${line.side}:${line.r}:${line.c}`)
    assert.ok(open.includes('right:1:1'))
    for (let hidden of ['bottom:1:1', 'right:2:1', 'right:3:2', 'right:3:3', 'bottom:2:3', 'bottom:3:3']) assert.ok(!open.includes(hidden), hidden)
  })
})
