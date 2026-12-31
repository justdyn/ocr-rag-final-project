import type { PreviewCell } from './file-preview-types.ts'
import { generalAlign } from './sheet-window.ts'

const STACKS: Record<string, string> = {
  calibri: 'Calibri, Carlito, sans-serif',
  'times new roman': '"Times New Roman", Tinos, "Liberation Serif", serif',
  arial: 'Arial, Arimo, "Liberation Sans", sans-serif',
  cambria: 'Cambria, Caladea, serif',
}

export function fontStack(name?: string | null) {
  // The name comes from the file, so drop anything that could end the quoted CSS string.
  let safe = (name || 'Calibri').replace(/[^\p{L}\p{N} ._-]/gu, '')
  return STACKS[safe.toLowerCase()] ?? `"${safe}", Calibri, Carlito, sans-serif`
}

/** One shorthand for both the DOM and the canvas, so what is measured is what is painted. */
export const cellFont = (cell: PreviewCell, zoom: number) =>
  `${cell.italic ? 'italic' : 'normal'} ${cell.bold ? 700 : 400} ${(cell.font_size ?? 11) * 96 / 72 * zoom / 100}px ${fontStack(cell.font_name)}`

export const cellPadding = (zoom: number) => 2 * zoom / 100
export const indentPx = (indent: number | undefined, zoom: number) => (indent ?? 0) * 9 * zoom / 100

export function cellAlign(cell: PreviewCell) {
  let align = cell.align && cell.align !== 'general' ? cell.align : generalAlign(cell.t)
  return align === 'right' ? 'right' : align === 'center' || align === 'centerContinuous' ? 'center' : 'left'
}
