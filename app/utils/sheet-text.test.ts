import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { cellAlign, cellFont, cellPadding, fontStack, indentPx } from './sheet-text.ts'
import { emptyCell } from './sheet-window.ts'

describe('sheet text', () => {
  it('falls back to metric-compatible fonts', () => {
    assert.equal(fontStack('Times New Roman'), '"Times New Roman", Tinos, "Liberation Serif", serif')
    assert.equal(fontStack('calibri'), 'Calibri, Carlito, sans-serif')
    assert.equal(fontStack(null), 'Calibri, Carlito, sans-serif')
    assert.equal(fontStack('Aptos'), '"Aptos", Calibri, Carlito, sans-serif')
  })
  it('keeps a hostile font name inside its own string', () => {
    assert.equal(fontStack('x"; position:fixed; y:"'), '"x positionfixed y", Calibri, Carlito, sans-serif')
  })
  it('converts points, padding and indent at zoom', () => {
    let cell = { ...emptyCell(1, 1), bold: true, italic: true, font_size: 12, font_name: 'Arial' }
    assert.equal(cellFont(cell, 100), 'italic 700 16px Arial, Arimo, "Liberation Sans", sans-serif')
    assert.equal(cellFont({ ...cell, bold: false, italic: false }, 150), 'normal 400 24px Arial, Arimo, "Liberation Sans", sans-serif')
    assert.deepEqual([cellPadding(100), cellPadding(150), indentPx(2, 100), indentPx(2, 150), indentPx(undefined, 100)], [2, 3, 18, 27, 0])
  })
  it('resolves general alignment by value type', () => {
    let align = (more: object) => cellAlign({ ...emptyCell(1, 1), ...more })
    assert.deepEqual([align({ t: 's' }), align({ t: 'n' }), align({ align: 'general', t: 'd' }), align({ t: 'b' }), align({ align: 'left', t: 'n' })], ['left', 'right', 'right', 'center', 'left'])
  })
})
