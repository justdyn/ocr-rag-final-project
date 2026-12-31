import type { PreviewCell } from './file-preview-types.ts'
import { cellAlign, cellPadding, indentPx } from './sheet-text.ts'
import type { MergeRect } from './sheet-window.ts'

export type OverflowSheet = { cells: Map<string, PreviewCell>; merges: Map<string, MergeRect>; colOffsets: number[]; zoom: number }
/** `leftPx`/`rightPx` is how far the text needs to reach past its cell; `clipLeft`/`clipRight` is how much of that is blocked. */
export type Overflow = { leftPx: number; rightPx: number; clipLeft: number; clipRight: number }

export function overflowExtent(cell: PreviewCell, sheet: OverflowSheet, measure: (cell: PreviewCell, zoom: number) => number): Overflow | null {
  let { cells, merges, colOffsets, zoom } = sheet
  if (cell.t !== 's' || !cell.v || cell.wrap || cell.shrink || merges.has(`${cell.r}:${cell.c}`)) return null
  let start = colOffsets[cell.c - 1]!, end = colOffsets[cell.c]!
  if (end === start) return null
  let extra = measure(cell, zoom) + 2 * cellPadding(zoom) + indentPx(cell.indent, zoom) - (end - start)
  // Canvas metrics differ from Excel's by up to a pixel.
  if (extra <= 1) return null

  let blocked = (col: number) => {
    let key = `${cell.r}:${col}`, neighbour = cells.get(key)
    return merges.has(key) || Boolean(neighbour && (neighbour.v || neighbour.f || neighbour.t))
  }
  let left = cell.c - 1, right = cell.c + 1
  while (left >= 1 && !blocked(left)) left--
  while (right < colOffsets.length && !blocked(right)) right++
  let align = cellAlign(cell)
  let leftPx = align === 'right' ? extra : align === 'center' ? extra / 2 : 0
  let rightPx = extra - leftPx
  return {
    leftPx, rightPx,
    clipLeft: Math.max(0, leftPx - (start - colOffsets[left]!)),
    clipRight: Math.max(0, rightPx - (colOffsets[right - 1]! - end)),
  }
}
