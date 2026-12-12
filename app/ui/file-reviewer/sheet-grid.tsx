import { on, ref, type Handle } from 'remix/component'
import type { PreviewCell, PreviewSheet } from '../../utils/file-preview-types.ts'
import { columnName, generalAlign, mergeIntersects, mergeLookup, sheetOffsets, spillExtent, visibleRange } from '../../utils/sheet-window.ts'

const GUTTER_X = 40, GUTTER_Y = 24
const point = (value: number) => `${value}px`
const edgeWidth = (weight: string | null | undefined) => weight === 'thick' ? 3 : weight === 'medium' ? 2 : weight ? 1 : 0

export function SheetGrid(handle: Handle<{ sheet: PreviewSheet; zoom: number; selected: PreviewCell; select: (cell: PreviewCell) => void }>) {
  let scrollTop = 0, scrollLeft = 0, clientWidth = 960, clientHeight = 600, frame = 0
  let cachedSheet: PreviewSheet | null = null, cachedZoom = -1, offsets = sheetOffsets(handle.props.sheet), merges = mergeLookup(handle.props.sheet.merges), byPosition = new Map<string, PreviewCell>()
  return () => {
    let { sheet, zoom, selected, select } = handle.props
    if (sheet !== cachedSheet || zoom !== cachedZoom) {
      cachedSheet = sheet; cachedZoom = zoom; offsets = sheetOffsets(sheet, zoom); merges = mergeLookup(sheet.merges); byPosition = new Map(sheet.cells.map((cell) => [`${cell.r}:${cell.c}`, cell]))
    }
    let { colOffsets, rowOffsets } = offsets
    let colRange = visibleRange(colOffsets, scrollLeft, clientWidth, 3)
    let rowRange = visibleRange(rowOffsets, scrollTop, clientHeight, 5)
    let c0 = colRange.start + 1, c1 = colRange.end + 1, r0 = rowRange.start + 1, r1 = rowRange.end + 1
    let visibleCells = new Map<string, PreviewCell>()
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) visibleCells.set(`${r}:${c}`, byPosition.get(`${r}:${c}`) ?? { r, c, v: null, f: null, bold: false, italic: false, align: null, wrap: false, font_size: null, border: {}, fill: null })
    for (let rect of merges.rects) if (mergeIntersects(rect, r0, r1, c0, c1)) visibleCells.set(`${rect.r}:${rect.c}`, byPosition.get(`${rect.r}:${rect.c}`) ?? { r: rect.r, c: rect.c, v: null, f: null, bold: false, italic: false, align: null, wrap: false, font_size: null, border: {}, fill: null })
    let rendered = new Set<string>()
    let width = (colOffsets.at(-1) ?? 0) + GUTTER_X, height = (rowOffsets.at(-1) ?? 0) + GUTTER_Y
    let activeMerge = merges.lookup.get(`${selected.r}:${selected.c}`)
    let output = [...visibleCells.values()].flatMap((at) => {
      let merge = merges.lookup.get(`${at.r}:${at.c}`)
      if (merge && (at.r !== merge.r || at.c !== merge.c)) return []
      if (rendered.has(`${at.r}:${at.c}`)) return []
      let rect = merge ?? { r: at.r, c: at.c, endR: at.r, endC: at.c }
      if (!mergeIntersects(rect, r0, r1, c0, c1)) return []
      rendered.add(`${at.r}:${at.c}`)
      let cell = byPosition.get(`${rect.r}:${rect.c}`) ?? { r: rect.r, c: rect.c, v: null, f: null, bold: false, italic: false, align: null, wrap: false, font_size: null, border: {}, fill: null }
      let align = cell.align ?? generalAlign(cell.t)
      let spill = merge ? { start: rect.c, end: rect.endC } : spillExtent(cell, byPosition, merges.lookup, align, c0, c1)
      let startC = Math.min(rect.c, spill.start), endC = Math.max(rect.endC, spill.end)
      let left = GUTTER_X + colOffsets[startC - 1]!, top = GUTTER_Y + rowOffsets[rect.r - 1]!
      let cellWidth = colOffsets[endC]! - colOffsets[startC - 1]!
      let cellHeight = rowOffsets[rect.endR]! - rowOffsets[rect.r - 1]!
      if (cellWidth === 0 || cellHeight === 0) return []
      let active = selected.r === rect.r && selected.c === rect.c
      let borderColor = '#000'
      let borders = cell.border ?? {}
      let spilled = spill.start !== rect.c || spill.end !== rect.endC
      let sourceStart = colOffsets[rect.c - 1]! - colOffsets[startC - 1]!
      let sourceEnd = sourceStart + colOffsets[rect.endC]! - colOffsets[rect.c - 1]!
      let background = spilled ? cell.fill ? `linear-gradient(to right, transparent ${point(sourceStart)}, ${cell.fill} ${point(sourceStart)}, ${cell.fill} ${point(sourceEnd)}, transparent ${point(sourceEnd)})` : 'transparent' : cell.fill ?? 'var(--color-oai-bg-primary)'
      return [<button key={`${rect.r}:${rect.c}`} data-cell={`${rect.r}:${rect.c}`} type="button" role="gridcell" aria-selected={active} aria-label={`${columnName(rect.c)}${rect.r}: ${cell.v ?? ''}`} tabIndex={active ? 0 : -1} mix={[on('click', () => select(cell)), on('keydown', (event) => {
        let e = event as KeyboardEvent
        let [r, c] = [selected.r, selected.c]
        let selectedRect = merges.lookup.get(`${r}:${c}`)
        if (e.key === 'ArrowDown') r = (selectedRect?.endR ?? r) + 1
        else if (e.key === 'ArrowUp') r = (selectedRect?.r ?? r) - 1
        else if (e.key === 'ArrowRight') c = (selectedRect?.endC ?? c) + 1
        else if (e.key === 'ArrowLeft') c = (selectedRect?.c ?? c) - 1
        else return
        e.preventDefault()
        while (r >= 1 && r <= sheet.max_row && (rowOffsets[r] === rowOffsets[r - 1] || (sheet.hidden_rows ?? []).includes(r))) r += e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
        while (c >= 1 && c <= sheet.max_col && (colOffsets[c] === colOffsets[c - 1] || (sheet.hidden_cols ?? []).includes(columnName(c)))) c += e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
        if (r < 1 || r > sheet.max_row || c < 1 || c > sheet.max_col) return
        let anchor = merges.lookup.get(`${r}:${c}`)
        let next = byPosition.get(`${anchor?.r ?? r}:${anchor?.c ?? c}`) ?? { ...cell, r: anchor?.r ?? r, c: anchor?.c ?? c, v: null }
        select(next)
        handle.queueTask(() => document.querySelector<HTMLElement>(`[data-cell="${next.r}:${next.c}"]`)?.focus())
      })]} style={{ position: 'absolute', display: 'flex', alignItems: 'flex-end', justifyContent: align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start', insetInlineStart: point(left), top: point(top), width: point(cellWidth), height: point(cellHeight), fontFamily: 'Calibri, Carlito, "Segoe UI", Arial, sans-serif', fontWeight: cell.bold ? 700 : 400, fontStyle: cell.italic ? 'italic' : 'normal', fontSize: point((cell.font_size ?? 11) * 96 / 72 * zoom / 100), whiteSpace: cell.wrap ? 'normal' : 'nowrap', textAlign: align, background, color: cell.color ?? 'var(--color-oai-text-primary)', borderTop: `${edgeWidth(borders.t) || 1}px solid ${edgeWidth(borders.t) ? borderColor : 'var(--color-oai-border)'}`, borderRight: `${edgeWidth(borders.r) || 1}px solid ${edgeWidth(borders.r) ? borderColor : 'var(--color-oai-border)'}`, borderBottom: `${edgeWidth(borders.b) || 1}px solid ${edgeWidth(borders.b) ? borderColor : 'var(--color-oai-border)'}`, borderLeft: `${edgeWidth(borders.l) || 1}px solid ${edgeWidth(borders.l) ? borderColor : 'var(--color-oai-border)'}`, boxShadow: active && !merge ? 'inset 0 0 0 2px var(--color-oai-selected)' : undefined, zIndex: active || merge ? 2 : cell.t === 's' ? 2 : 1 }} className="overflow-hidden px-1 text-xs focus-visible:outline-2 focus-visible:outline-oai-selected">{cell.v}</button>]
    })
    let headerCols = Array.from({ length: c1 - c0 + 1 }, (_, i) => c0 + i).filter((col) => colOffsets[col]! > colOffsets[col - 1]!)
    let headerRows = Array.from({ length: r1 - r0 + 1 }, (_, i) => r0 + i).filter((row) => rowOffsets[row]! > rowOffsets[row - 1]!)
    let selectedColumn = selected.c, selectedRow = selected.r
    return <div className="relative min-h-0 flex-1 overflow-auto bg-oai-bg-primary [overscroll-behavior:contain]" role="region" aria-label={`${sheet.name} spreadsheet`} mix={[ref((element, signal) => {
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
      <div style={{ position: 'relative', width: point(width), height: point(height) }} role="grid" aria-rowcount={sheet.max_row} aria-colcount={sheet.max_col}>
        {output}
        <span aria-hidden="true" style={{ position: 'sticky', left: 0, top: 0, display: 'block', width: point(GUTTER_X), height: point(GUTTER_Y), marginBottom: point(-GUTTER_Y), background: 'var(--color-oai-bg-tertiary)', zIndex: 11 }} className="border border-oai-border" />
        <div role="row" className="pointer-events-none sticky top-0 z-10 h-0 overflow-visible">
          {headerCols.map((col) => <span role="columnheader" key={col} style={{ position: 'absolute', left: point(GUTTER_X + colOffsets[col - 1]!), top: '0', width: point(colOffsets[col]! - colOffsets[col - 1]!), height: point(GUTTER_Y), background: selectedColumn === col ? 'color-mix(in srgb, var(--color-oai-bg-tertiary) 82%, var(--color-oai-text-primary))' : 'var(--color-oai-bg-tertiary)', color: 'var(--color-oai-text-primary)' }} className="flex items-center justify-center border border-oai-border text-xs">{columnName(col)}</span>)}
        </div>
        <div role="row" className="pointer-events-none sticky left-0 z-10 w-0 overflow-visible">
          {headerRows.map((row) => <span role="rowheader" key={row} style={{ position: 'absolute', left: 0, top: point(GUTTER_Y + rowOffsets[row - 1]!), width: point(GUTTER_X), height: point(rowOffsets[row]! - rowOffsets[row - 1]!), background: selectedRow === row ? 'color-mix(in srgb, var(--color-oai-bg-tertiary) 82%, var(--color-oai-text-primary))' : 'var(--color-oai-bg-tertiary)', color: 'var(--color-oai-text-primary)' }} className="flex items-center justify-center border border-oai-border text-xs">{row}</span>)}
        </div>
        <span data-selection-outline="" aria-hidden="true" style={{ position: 'absolute', insetInlineStart: point(GUTTER_X + colOffsets[(activeMerge?.c ?? selected.c) - 1]!), top: point(GUTTER_Y + rowOffsets[(activeMerge?.r ?? selected.r) - 1]!), width: point(colOffsets[activeMerge?.endC ?? selected.c]! - colOffsets[(activeMerge?.c ?? selected.c) - 1]!), height: point(rowOffsets[activeMerge?.endR ?? selected.r]! - rowOffsets[(activeMerge?.r ?? selected.r) - 1]!), boxShadow: 'inset 0 0 0 2px var(--color-oai-selected)', zIndex: 4, pointerEvents: 'none' }} />
      </div>
    </div>
  }
}
