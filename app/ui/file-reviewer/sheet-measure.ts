import type { PreviewCell } from '../../utils/file-preview-types.ts'
import { cellFont } from '../../utils/sheet-text.ts'

/** Browser-only text widths. `onFonts` runs once late fonts have settled and the cached widths are stale. */
export function createMeasurer(signal: AbortSignal, onFonts: () => void) {
  let context: CanvasRenderingContext2D | null | undefined
  let widths = new Map<string, number>()
  void document.fonts?.ready.then(() => {
    if (signal.aborted) return
    widths.clear()
    onFonts()
  })
  return (cell: PreviewCell, zoom: number) => {
    let font = cellFont(cell, zoom), key = `${font}\n${cell.v}`
    let width = widths.get(key)
    if (width === undefined) {
      context ??= document.createElement('canvas').getContext('2d')
      if (context) context.font = font
      width = context?.measureText(cell.v ?? '').width ?? 0
      widths.set(key, width)
    }
    return width
  }
}
