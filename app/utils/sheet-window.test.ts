import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { colPx, generalAlign, indexAt, mergeLookup, previewCandidates, prefix, rowPx, sheetOffsets, sheetWindow, spillExtent, visibleRange } from './sheet-window.ts'
import type { PreviewCell, PreviewSheet } from './file-preview-types.ts'

const cell = (r: number, c: number, v: string | null, t?: PreviewCell['t']): PreviewCell => ({ r, c, v, f: null, bold: false, italic: false, align: null, wrap: false, font_size: null, border: {}, fill: null, t })
const sheet = (cells: PreviewCell[], merges: string[] = []): PreviewSheet => ({ name: 'Sheet', max_row: 30, max_col: 12, col_widths: { A: 4, B: 18, F: 24 }, row_heights: { '2': 30 }, merges, cells })

describe('file reviewer utilities', () => {
  it('allowlists Office, PDF and PNG/JPEG artifacts in the current thread', () => {
    let found = previewCandidates([{ attachments: [
      { file_id: 'f1', filename: 'budget.xlsx', content_type: null },
      { file_id: 'f2', filename: 'notes.pdf', content_type: 'application/pdf' },
      { file_id: 'f3', filename: 'receipt.png', content_type: 'image/png' },
    ], spj_output: { id: 'o1', files: [{ kind: 'docx', filename: 'letter.docx' }, { kind: 'pdf', filename: 'letter.pdf' }] } }])
    assert.deepEqual(found.map((file) => file.id), ['f1', 'f2', 'f3', 'spj:o1:docx', 'spj:o1:pdf'])
    assert.equal(found.find((file) => file.id === 'f3')?.kind, 'image')
    assert.equal(previewCandidates([{ attachments: [{ file_id: 'g', filename: 'anim.gif', content_type: 'image/gif' }] }]).length, 0)
  })
  it('converts Excel width and point dimensions', () => {
    assert.equal(colPx(8.43), 64)
    assert.equal(colPx(18), 131)
    assert.equal(colPx(9.5), 71)
    assert.equal(rowPx(15), 20)
    assert.equal(rowPx(30), 40)
    assert.equal(rowPx(18), 24)
  })
  it('uses variable prefix offsets and binary-searches them', () => {
    let offsets = prefix([64, 131, 0, 168])
    assert.deepEqual(offsets, [0, 64, 195, 195, 363])
    assert.equal(indexAt(offsets, 194), 1)
    assert.equal(indexAt(offsets, 195), 3)
  })
  it('adds overscan around visible offset range', () => {
    assert.deepEqual(visibleRange(prefix([10, 20, 30, 40, 50]), 21, 10, 1), { start: 0, end: 3 })
  })
  it('sizes sheet with fallback defaults, zoom and hidden dimensions', () => {
    let offsets = sheetOffsets({ ...sheet([]), max_row: 3, max_col: 3, hidden_cols: ['B'], hidden_rows: [2] }, 200)
    assert.deepEqual(offsets.colOffsets, [0, 66, 66, 194])
    assert.deepEqual(offsets.rowOffsets, [0, 40, 40, 80])
  })
  it('keeps intersecting merge even when anchor is outside window', () => {
    let result = sheetWindow({ ...sheet([cell(2, 2, 'merged')], ['B2:L2']), max_row: 30, max_col: 12 }, 2, 8, 4, 2)
    assert.deepEqual(result.merges, [{ r: 2, c: 2, endC: 12, endR: 2 }])
  })
  it('stops string spill before a nonempty neighbor', () => {
    let source = cell(9, 2, 'label', 's')
    let cells = new Map([['9:2', source], ['9:6', cell(9, 6, 'number', 'n')]])
    assert.deepEqual(spillExtent(source, cells, new Map(), 'left', 1, 8), { start: 2, end: 5 })
  })
  it('treats styled empty cells as empty and blank formulas as occupied', () => {
    let source = cell(9, 2, 'label', 's')
    let styledEmpty = cell(9, 3, '', undefined)
    let formula = { ...cell(9, 4, '', undefined), f: '=IF(A1,"","")' }
    assert.deepEqual(spillExtent(source, new Map([['9:2', source], ['9:3', styledEmpty], ['9:4', formula]]), new Map(), 'left', 1, 6), { start: 2, end: 3 })
  })
  it('blocks string spill at merged neighbors', () => {
    let source = cell(9, 2, 'label', 's')
    let merges = mergeLookup(['C9:D9']).lookup
    assert.deepEqual(spillExtent(source, new Map([['9:2', source]]), merges, 'left', 1, 8), { start: 2, end: 2 })
  })
  it('spills only strings, including cached formula strings', () => {
    for (let type of ['n', 'd', 'b', 'e'] as const) {
      let source = cell(1, 2, 'value', type)
      assert.deepEqual(spillExtent(source, new Map([['1:2', source]]), new Map(), 'left', 1, 5), { start: 2, end: 2 })
    }
    let formulaText = { ...cell(1, 2, 'cached string', 's'), f: '="cached string"' }
    assert.deepEqual(spillExtent(formulaText, new Map([['1:2', formulaText]]), new Map(), 'left', 1, 5), { start: 2, end: 5 })
    let oldShape: PreviewSheet = { name: 'Old', max_row: 1, max_col: 1, col_widths: {}, row_heights: {}, merges: [], cells: [cell(1, 1, 'legacy')] }
    assert.equal(oldShape.hidden_cols, undefined)
    assert.equal(oldShape.cells[0]!.t, undefined)
  })
  it('uses Excel general alignment by value type', () => {
    assert.deepEqual(['s', 'n', 'd', 'b', 'e'].map((type) => generalAlign(type as PreviewCell['t'])), ['left', 'right', 'right', 'center', 'center'])
  })
  it('spills right-aligned strings left', () => {
    let source = cell(1, 4, 'right', 's')
    assert.deepEqual(spillExtent(source, new Map([['1:4', source]]), new Map(), 'right', 1, 6), { start: 1, end: 4 })
  })
})
