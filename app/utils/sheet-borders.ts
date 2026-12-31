import type { BorderSide, PreviewCell } from './file-preview-types.ts'
import type { MergeRect } from './sheet-window.ts'

/** The line right of or below (r, c). `c` or `r` is one less than the first visible index on a leading edge. */
export type Boundary = { r: number; c: number; side: 'right' | 'bottom'; nextR: number; nextC: number }
export type Edge = Boundary & { style: string; color: string }
type Cells = Map<string, PreviewCell>
type Merges = Map<string, MergeRect>

// Lightest first: a style's position is its weight.
const STROKES: [style: string, width: number, lineStyle: string, alpha?: number][] = [
  ['hair', 1, 'solid', 0.5], ['dotted', 1, 'dotted'], ['dashDot', 1, 'dashed'], ['dashDotDot', 1, 'dashed'], ['dashed', 1, 'dashed'],
  ['thin', 1, 'solid'], ['mediumDashDotDot', 2, 'dashed'], ['slantDashDot', 2, 'dashed'], ['mediumDashDot', 2, 'dashed'],
  ['mediumDashed', 2, 'dashed'], ['medium', 2, 'solid'], ['double', 3, 'double'], ['thick', 3, 'solid'],
]
export const BORDER_WEIGHT = new Map(STROKES.map(([style], weight) => [style, weight]))

export function borderCss(style: string) {
  let [, width, lineStyle, alpha = 1] = STROKES[BORDER_WEIGHT.get(style) ?? BORDER_WEIGHT.get('thin')!]!
  return { width, lineStyle, alpha }
}

function heavier(first: BorderSide | undefined, second: BorderSide | undefined) {
  if (!first || !second) return first ?? second
  // Excel keeps the right or lower cell's side on a tie.
  return (BORDER_WEIGHT.get(first.s) ?? 0) > (BORDER_WEIGHT.get(second.s) ?? 0) ? first : second
}

/** Every line between visible cells, minus the ones inside a merge. `rows` and `cols` hold visible indexes only. */
function boundaries(merges: Merges, rows: number[], cols: number[]) {
  let lines: Boundary[] = []
  if (!rows.length || !cols.length) return lines
  let add = (line: Boundary) => {
    let merge = merges.get(`${line.r}:${line.c}`)
    if (!merge || merge !== merges.get(`${line.nextR}:${line.nextC}`)) lines.push(line)
  }
  for (let r of rows) for (let i = 0; i <= cols.length; i++) {
    let c = cols[i - 1] ?? cols[0]! - 1
    add({ r, c, side: 'right', nextR: r, nextC: cols[i] ?? c + 1 })
  }
  for (let c of cols) for (let i = 0; i <= rows.length; i++) {
    let r = rows[i - 1] ?? rows[0]! - 1
    add({ r, c, side: 'bottom', nextR: rows[i] ?? r + 1, nextC: c })
  }
  return lines
}

export function resolveEdges(cells: Cells, merges: Merges, rows: number[], cols: number[]): Edge[] {
  return boundaries(merges, rows, cols).flatMap((line) => {
    let before = cells.get(`${line.r}:${line.c}`)?.border, after = cells.get(`${line.nextR}:${line.nextC}`)?.border
    let side = line.side === 'right' ? heavier(before?.r, after?.l) : heavier(before?.b, after?.t)
    return side ? [{ ...line, style: side.s, color: side.c }] : []
  })
}

/** Where a gridline may show: no border drawn, and no fill on either side. */
export function openBoundaries(cells: Cells, merges: Merges, rows: number[], cols: number[], edges: Edge[]): Boundary[] {
  let drawn = new Set(edges.map((edge) => `${edge.side}:${edge.r}:${edge.c}`))
  let filled = (r: number, c: number) => {
    let merge = merges.get(`${r}:${c}`)
    return cells.get(merge ? `${merge.r}:${merge.c}` : `${r}:${c}`)?.fill
  }
  return boundaries(merges, rows, cols).filter((line) => line.r > 0 && line.c > 0
    && !drawn.has(`${line.side}:${line.r}:${line.c}`) && !filled(line.r, line.c) && !filled(line.nextR, line.nextC))
}
