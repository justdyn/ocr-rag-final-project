import type { CellValueType, PreviewCandidate, PreviewCell, PreviewSheet } from './file-preview-types.ts'

export const colPx = (chars = 8.43) => Math.floor((Math.trunc(chars * 256) + Math.trunc(128 / 7)) / 256 * 7) + 5
export const rowPx = (points = 15) => Math.round(points * 96 / 72)
export const columnNumber = (letters: string) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0)
export const columnName = (value: number) => {
  let name = ''
  while (value) { value--; name = String.fromCharCode(value % 26 + 65) + name; value = Math.floor(value / 26) }
  return name
}

export function prefix(sizes: number[]) {
  let offsets = [0]
  for (let size of sizes) offsets.push(offsets.at(-1)! + size)
  return offsets
}

export function indexAt(offsets: number[], px: number) {
  let lo = 0, hi = offsets.length - 2
  while (lo < hi) {
    let mid = (lo + hi + 1) >> 1
    if (offsets[mid]! <= px) lo = mid
    else hi = mid - 1
  }
  return lo
}

export function sheetOffsets(sheet: PreviewSheet, zoom = 100) {
  let scale = zoom / 100
  let hiddenCols = new Set(sheet.hidden_cols ?? [])
  let hiddenRows = new Set(sheet.hidden_rows ?? [])
  return {
    colOffsets: prefix(Array.from({ length: Math.min(60, sheet.max_col) }, (_, i) => {
      let name = columnName(i + 1)
      let width = sheet.col_widths[name] ?? sheet.default_col_width ?? 8.43
      return hiddenCols.has(name) || width === 0 ? 0 : colPx(width) * scale
    })),
    rowOffsets: prefix(Array.from({ length: Math.min(2000, sheet.max_row) }, (_, i) => {
      let row = i + 1
      let height = sheet.row_heights[String(row)] ?? sheet.default_row_height ?? 15
      return hiddenRows.has(row) || height === 0 ? 0 : rowPx(height) * scale
    })),
  }
}

export function visibleRange(offsets: number[], scroll: number, size: number, overscan = 4) {
  let count = offsets.length - 1
  return { start: Math.max(0, indexAt(offsets, scroll) - overscan), end: Math.min(count - 1, indexAt(offsets, scroll + size) + overscan) }
}

export type MergeRect = { r: number; c: number; endR: number; endC: number }
export function mergeLookup(merges: string[]) {
  let lookup = new Map<string, MergeRect>()
  let rects = merges.flatMap((merge) => {
    let match = merge.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/)
    if (!match) return []
    let rect = { c: columnNumber(match[1]!), r: Number(match[2]), endC: columnNumber(match[3]!), endR: Number(match[4]) }
    for (let r = rect.r; r <= rect.endR; r++) for (let c = rect.c; c <= rect.endC; c++) lookup.set(`${r}:${c}`, rect)
    return [rect]
  })
  return { lookup, rects }
}

export function mergeIntersects(rect: MergeRect, rowStart: number, rowEnd: number, colStart: number, colEnd: number) {
  return rect.r <= rowEnd && rect.endR >= rowStart && rect.c <= colEnd && rect.endC >= colStart
}

export function generalAlign(type?: CellValueType) {
  return type === 'n' || type === 'd' ? 'right' : type === 'b' || type === 'e' ? 'center' : 'left'
}

export function spillExtent(cell: PreviewCell, cells: Map<string, PreviewCell>, merges: Map<string, MergeRect>, align: string, minCol: number, maxCol: number) {
  let start = cell.c, end = cell.c
  if (cell.t !== 's' || cell.wrap || merges.has(`${cell.r}:${cell.c}`)) return { start, end }
  let empty = (col: number) => {
    let neighbor = cells.get(`${cell.r}:${col}`)
    return (!neighbor || ((neighbor.v == null || neighbor.v === '') && !neighbor.f)) && !merges.has(`${cell.r}:${col}`)
  }
  let left = 0, right = 0
  while (cell.c - left - 1 >= minCol && empty(cell.c - left - 1)) left++
  while (cell.c + right + 1 <= maxCol && empty(cell.c + right + 1)) right++
  if (align === 'right') start -= left
  else if (align === 'center') { let each = Math.min(left, right); start -= each; end += each }
  else end += right
  return { start, end }
}

export function sheetWindow(sheet: PreviewSheet, rowStart: number, colStart: number, rows = 50, cols = 20) {
  rowStart = Math.min(2000, Math.max(1, rowStart))
  colStart = Math.min(60, Math.max(1, colStart))
  let rowEnd = Math.min(sheet.max_row, rowStart + rows - 1, 2000)
  let colEnd = Math.min(sheet.max_col, colStart + cols - 1, 60)
  let cells = sheet.cells.filter((cell) => cell.r >= rowStart && cell.r <= rowEnd && cell.c >= colStart && cell.c <= colEnd)
  let merges = mergeLookup(sheet.merges).rects.filter((rect) => mergeIntersects(rect, rowStart, rowEnd, colStart, colEnd))
  return { rowStart, rowEnd, colStart, colEnd, cells, merges }
}

export function previewCandidates(messages: { attachments?: { file_id: string; filename: string; content_type: string | null }[]; spj_output?: { id: string; files: { kind: string; filename: string }[] } | null }[]) {
  let candidates = new Map<string, PreviewCandidate>()
  for (let message of messages) {
    for (let file of message.attachments ?? []) {
      let kind: PreviewCandidate['kind'] | null = null
      if (/\.xlsx$/i.test(file.filename) || file.content_type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') kind = 'xlsx'
      else if (/\.docx$/i.test(file.filename) || file.content_type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') kind = 'docx'
      else if (/\.pdf$/i.test(file.filename) || file.content_type === 'application/pdf') kind = 'pdf'
      else if (/\.(png|jpe?g)$/i.test(file.filename) || file.content_type === 'image/png' || file.content_type === 'image/jpeg') kind = 'image'
      if (kind) candidates.set(file.file_id, { id: file.file_id, filename: file.filename, kind })
    }
    for (let file of message.spj_output?.files ?? []) {
      if (file.kind !== 'xlsx' && file.kind !== 'docx' && file.kind !== 'pdf') continue
      let outputId = message.spj_output!.id
      let id = `spj:${outputId}:${file.kind}`
      candidates.set(id, { id, filename: file.filename, kind: file.kind, outputId })
    }
  }
  return [...candidates.values()]
}
