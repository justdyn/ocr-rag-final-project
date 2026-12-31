import { on, ref, type Handle } from 'remix/component'
import type { PreviewCell, PreviewSheet } from '../../utils/file-preview-types.ts'
import { borderCss, openBoundaries, resolveEdges, type Boundary, type Edge } from '../../utils/sheet-borders.ts'
import { overflowExtent, type Overflow } from '../../utils/sheet-overflow.ts'
import { scrollCellIntoView } from '../../utils/sheet-scroll.ts'
import { cellAlign, cellFont, cellPadding, indentPx } from '../../utils/sheet-text.ts'
import { columnName, emptyCell, mergeIntersects, mergeLookup, sheetOffsets, visibleRange, type MergeRect } from '../../utils/sheet-window.ts'
import { createMeasurer } from './sheet-measure.ts'

const GUTTER_X = 40, GUTTER_Y = 24
const ALIGN: Record<string, string> = { left: 'flex-start', center: 'center', right: 'flex-end' }
const VALIGN: Record<string, string> = { top: 'flex-start', justify: 'flex-start', center: 'center', distributed: 'center' }
const HEADER = 'flex items-center justify-center border border-oai-border text-oai-caption'
const point = (value: number) => `${value}px`
const headerColors = (active: boolean) => ({
  background: active ? 'color-mix(in srgb, var(--color-oai-bg-tertiary) 82%, var(--color-oai-text-primary))' : 'var(--color-oai-bg-tertiary)',
  color: 'var(--color-oai-text-primary)',
})

export function SheetGrid(handle: Handle<{ sheet: PreviewSheet; zoom: number; selected: PreviewCell; select: (cell: PreviewCell) => void }>) {
  let scrollTop = 0, scrollLeft = 0, clientWidth = 960, clientHeight = 600, frame = 0
  let scroller: HTMLElement | undefined
  let cachedSheet: PreviewSheet | null = null, cachedZoom = -1, cachedRange = ''
  let offsets = sheetOffsets(handle.props.sheet), merges = mergeLookup(handle.props.sheet.merges), cells = new Map<string, PreviewCell>()
  let edges: Edge[] = [], open: Boundary[] = []
  let measure = createMeasurer(handle.signal, () => void handle.update())

  function navigate(event: KeyboardEvent) {
    let { sheet, selected, select } = handle.props, { colOffsets, rowOffsets } = offsets
    let { r, c } = selected, from = merges.lookup.get(`${r}:${c}`)
    if (event.key === 'ArrowDown') r = (from?.endR ?? r) + 1
    else if (event.key === 'ArrowUp') r = (from?.r ?? r) - 1
    else if (event.key === 'ArrowRight') c = (from?.endC ?? c) + 1
    else if (event.key === 'ArrowLeft') c = (from?.c ?? c) - 1
    else return
    event.preventDefault()
    while (r >= 1 && r <= sheet.max_row && rowOffsets[r] === rowOffsets[r - 1]) r += event.key === 'ArrowDown' ? 1 : -1
    while (c >= 1 && c <= sheet.max_col && colOffsets[c] === colOffsets[c - 1]) c += event.key === 'ArrowRight' ? 1 : -1
    if (r < 1 || r > sheet.max_row || c < 1 || c > sheet.max_col) return
    let rect = merges.lookup.get(`${r}:${c}`) ?? { r, c, endR: r, endC: c }, key = `${rect.r}:${rect.c}`
    select(cells.get(key) ?? emptyCell(rect.r, rect.c))
    if (!scroller) return
    let left = colOffsets[rect.c - 1]!, top = rowOffsets[rect.r - 1]!
    scrollCellIntoView(scroller, {
      left: GUTTER_X + left, top: GUTTER_Y + top, width: colOffsets[rect.endC]! - left, height: rowOffsets[rect.endR]! - top,
    }, GUTTER_X, GUTTER_Y)
    scrollLeft = scroller.scrollLeft; scrollTop = scroller.scrollTop
    handle.queueTask(() => scroller?.querySelector<HTMLElement>(`[data-cell="${key}"]`)?.focus({ preventScroll: true }))
  }

  function cellText(cell: PreviewCell, width: number, zoom: number, overflow?: Overflow) {
    let align = cellAlign(cell), pad = cellPadding(zoom), indent = indentPx(cell.indent, zoom)
    let room = width - 2 * pad - indent, needed = cell.shrink && !cell.wrap ? measure(cell, zoom) : 0
    let clipped = overflow && (overflow.clipLeft || overflow.clipRight)
    return <span data-cell-text="" data-overflow={overflow ? '' : undefined} style={{
      position: 'absolute', top: '0', bottom: '0', left: point(-(overflow?.leftPx ?? 0)), right: point(-(overflow?.rightPx ?? 0)),
      display: 'flex', alignItems: VALIGN[cell.valign ?? ''] ?? 'flex-end', justifyContent: ALIGN[align], textAlign: align,
      overflow: 'hidden', pointerEvents: 'none', clipPath: clipped ? `inset(0 ${point(overflow!.clipRight)} 0 ${point(overflow!.clipLeft)})` : undefined,
      paddingLeft: point(pad + (align === 'left' ? indent : 0)), paddingRight: point(pad + (align === 'right' ? indent : 0)),
      font: cellFont(cell, needed > room ? zoom * Math.max(0, room) / needed : zoom), letterSpacing: 'normal',
      whiteSpace: cell.wrap ? 'pre-wrap' : 'pre', overflowWrap: cell.wrap ? 'anywhere' : undefined, color: cell.color ?? '#000',
      textDecoration: [cell.underline && 'underline', cell.strike && 'line-through'].filter(Boolean).join(' ') || undefined,
    }}>{cell.wrap ? cell.v : cell.v?.replace(/\r?\n/g, ' ')}</span>
  }

  return () => {
    let { sheet, zoom, selected, select } = handle.props
    if (sheet !== cachedSheet || zoom !== cachedZoom) {
      cachedSheet = sheet; cachedZoom = zoom; cachedRange = ''
      offsets = sheetOffsets(sheet, zoom); merges = mergeLookup(sheet.merges); cells = new Map(sheet.cells.map((cell) => [`${cell.r}:${cell.c}`, cell]))
    }
    let { colOffsets, rowOffsets } = offsets
    let colRange = visibleRange(colOffsets, scrollLeft, clientWidth, 3), rowRange = visibleRange(rowOffsets, scrollTop, clientHeight, 5)
    let c0 = colRange.start + 1, c1 = colRange.end + 1, r0 = rowRange.start + 1, r1 = rowRange.end + 1
    let shownIndexes = (offsets: number[], from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((i) => offsets[i]! > offsets[i - 1]!)
    let cols = shownIndexes(colOffsets, c0, c1), rows = shownIndexes(rowOffsets, r0, r1)
    let range = [r0, r1, c0, c1].join()
    if (range !== cachedRange) {
      cachedRange = range
      edges = resolveEdges(cells, merges.lookup, rows, cols)
      open = openBoundaries(cells, merges.lookup, rows, cols, edges)
    }

    let shown = new Map<string, MergeRect>()
    for (let r of rows) for (let c of cols) if (!merges.lookup.has(`${r}:${c}`)) shown.set(`${r}:${c}`, { r, c, endR: r, endC: c })
    for (let rect of merges.rects) if (mergeIntersects(rect, r0, r1, c0, c1)) shown.set(`${rect.r}:${rect.c}`, rect)
    let overflows = new Map<string, Overflow>(), spans = new Map<number, [from: number, to: number][]>()
    // Scan whole rows: a cell scrolled out of view can still reach into it.
    for (let r of rows) for (let c = 1; c < colOffsets.length; c++) {
      let key = `${r}:${c}`, cell = cells.get(key)
      let overflow = cell && overflowExtent(cell, { cells, merges: merges.lookup, colOffsets, zoom }, measure)
      if (!overflow) continue
      let from = colOffsets[c - 1]! - overflow.leftPx + overflow.clipLeft, to = colOffsets[c]! + overflow.rightPx - overflow.clipRight
      if (to <= colOffsets[c0 - 1]! || from >= colOffsets[c1]!) continue
      overflows.set(key, overflow); shown.set(key, { r, c, endR: r, endC: c })
      spans.set(r, [...spans.get(r) ?? [], [from, to]])
    }
    let gridlines = sheet.show_grid_lines === false ? '' : open.map(({ side, r, c }) => {
      // Half a pixel in, so a 1px stroke covers the same device pixel as a 1px border on this edge.
      let x = colOffsets[c]! + 0.5, y = rowOffsets[r]! + 0.5
      if (side === 'bottom') return `M${colOffsets[c - 1]} ${y}H${colOffsets[c]}`
      return spans.get(r)?.some(([from, to]) => from < colOffsets[c]! && colOffsets[c]! < to) ? '' : `M${x} ${rowOffsets[r - 1]}V${rowOffsets[r]}`
    }).join('')

    let boxOf = (rect: MergeRect) => {
      let left = colOffsets[rect.c - 1]!, top = rowOffsets[rect.r - 1]!
      return { left, top, width: colOffsets[rect.endC]! - left, height: rowOffsets[rect.endR]! - top }
    }
    let place = (rect: MergeRect) => {
      let box = boxOf(rect)
      return { position: 'absolute' as const, insetInlineStart: point(GUTTER_X + box.left), top: point(GUTTER_Y + box.top), width: point(box.width), height: point(box.height) }
    }
    let visible = [...shown].filter(([, rect]) => { let box = boxOf(rect); return box.width > 0 && box.height > 0 })
    let width = (colOffsets.at(-1) ?? 0) + GUTTER_X, height = (rowOffsets.at(-1) ?? 0) + GUTTER_Y
    return <div className="relative min-h-0 flex-1 overflow-auto bg-oai-bg-primary [overscroll-behavior:contain]" role="region" aria-label={`${sheet.name} spreadsheet`} mix={[ref((element, signal) => {
      scroller = element as HTMLElement
      if (typeof ResizeObserver === 'undefined') return
      let timer: ReturnType<typeof setTimeout>
      const observer = new ResizeObserver(() => {
        clearTimeout(timer)
        timer = setTimeout(() => {
          if (element.closest('[data-reviewer-resizing]')) return
          clientWidth = element.clientWidth
          clientHeight = element.clientHeight
          handle.update()
        }, 120)
      })
      observer.observe(element)
      const host = element.closest('[data-chat-host]')
      const dragEnd = new MutationObserver(() => {
        if (!host?.hasAttribute('data-reviewer-resizing')) {
          clearTimeout(timer)
          timer = setTimeout(() => {
            clientWidth = element.clientWidth
            clientHeight = element.clientHeight
            handle.update()
          }, 120)
        }
      })
      if (host) dragEnd.observe(host, { attributes: true, attributeFilter: ['data-reviewer-resizing'] })
      signal.addEventListener('abort', () => {
        observer.disconnect()
        dragEnd.disconnect()
        clearTimeout(timer)
        cancelAnimationFrame(frame)
        frame = 0
      }, { once: true })
    }), on('scroll', (event) => {
      if (frame) return
      let element = event.currentTarget as HTMLElement
      frame = requestAnimationFrame(() => { frame = 0; scrollTop = element.scrollTop; scrollLeft = element.scrollLeft; clientWidth = element.clientWidth; clientHeight = element.clientHeight; handle.update() })
    })]}>
      <div style={{ position: 'relative', width: point(width), height: point(height), background: '#fff' }} role="grid" aria-rowcount={sheet.max_row} aria-colcount={sheet.max_col}>
        <div data-sheet-layer="fills" aria-hidden="true">
          {visible.map(([key, rect]) => { let fill = cells.get(key)?.fill; return fill ? <span key={key} data-fill={key} style={{ ...place(rect), background: fill }} /> : null })}
        </div>
        <svg data-sheet-layer="gridlines" aria-hidden="true" width="1" height="1" style={{ position: 'absolute', left: point(GUTTER_X), top: point(GUTTER_Y), overflow: 'visible', pointerEvents: 'none' }}>
          <path d={gridlines} fill="none" stroke="#e1e1e1" stroke-width="1" shape-rendering="crispEdges" />
        </svg>
        {visible.map(([key, rect]) => {
          let cell = cells.get(key) ?? emptyCell(rect.r, rect.c), active = selected.r === rect.r && selected.c === rect.c
          return <button key={key} data-cell={key} type="button" role="gridcell" aria-selected={active} aria-label={`${columnName(rect.c)}${rect.r}: ${cell.v ?? ''}`} tabIndex={active ? 0 : -1}
            mix={[on('click', () => select(cell)), on('keydown', (event) => navigate(event as KeyboardEvent))]}
            style={{ ...place(rect), background: 'transparent' }} className="focus-visible:outline-2 focus-visible:outline-oai-selected">{cell.v ? cellText(cell, boxOf(rect).width, zoom, overflows.get(key)) : null}</button>
        })}
        <div data-sheet-layer="borders" aria-hidden="true" style={{ position: 'absolute', left: point(GUTTER_X), top: point(GUTTER_Y), zIndex: 3, pointerEvents: 'none' }}>
          {edges.map(({ side, r, c, style, color }) => {
            let { width, lineStyle, alpha } = borderCss(style), stroke = `${width}px ${lineStyle} ${color}`
            // Run solid strokes past the corner so two thick edges meet without a notch.
            let join = lineStyle === 'solid' && width > 1 ? width / 2 : 0
            return <span key={`${side}:${r}:${c}`} data-edge={`${side}:${r}:${c}`} style={side === 'right'
              ? { position: 'absolute', left: point(colOffsets[c]! - width / 2), top: point(rowOffsets[r - 1]!), height: point(rowOffsets[r]! - rowOffsets[r - 1]!), borderLeft: stroke, opacity: alpha }
              : { position: 'absolute', left: point(colOffsets[c - 1]! - join), top: point(rowOffsets[r]! - width / 2), width: point(colOffsets[c]! - colOffsets[c - 1]! + 2 * join), borderTop: stroke, opacity: alpha }} />
          })}
        </div>
        <span aria-hidden="true" style={{ position: 'sticky', left: 0, top: 0, display: 'block', width: point(GUTTER_X), height: point(GUTTER_Y), marginBottom: point(-GUTTER_Y), background: 'var(--color-oai-bg-tertiary)', zIndex: 11 }} className="border border-oai-border" />
        <div role="row" className="pointer-events-none sticky top-0 z-10 h-0 overflow-visible">
          {cols.map((col) => <span role="columnheader" key={col} style={{ position: 'absolute', left: point(GUTTER_X + colOffsets[col - 1]!), top: '0', width: point(colOffsets[col]! - colOffsets[col - 1]!), height: point(GUTTER_Y), ...headerColors(selected.c === col) }} className={HEADER}>{columnName(col)}</span>)}
        </div>
        <div role="row" className="pointer-events-none sticky left-0 z-10 w-0 overflow-visible">
          {rows.map((row) => <span role="rowheader" key={row} style={{ position: 'absolute', left: 0, top: point(GUTTER_Y + rowOffsets[row - 1]!), width: point(GUTTER_X), height: point(rowOffsets[row]! - rowOffsets[row - 1]!), ...headerColors(selected.r === row) }} className={HEADER}>{row}</span>)}
        </div>
        <span data-selection-outline="" aria-hidden="true" style={{ ...place(merges.lookup.get(`${selected.r}:${selected.c}`) ?? { r: selected.r, c: selected.c, endR: selected.r, endC: selected.c }), boxShadow: 'inset 0 0 0 2px var(--color-oai-selected)', zIndex: 4, pointerEvents: 'none' }} />
      </div>
    </div>
  }
}
