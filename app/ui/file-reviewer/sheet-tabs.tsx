import { on, type Handle } from 'remix/component'
import type { PreviewSheet } from '../../utils/file-preview-types.ts'

export function SheetTabs(handle: Handle<{ sheets: PreviewSheet[]; active: number; select: (index: number) => void }>) {
  return () => <div role="tablist" aria-label="Worksheets" className="flex h-11 shrink-0 gap-1 overflow-x-auto border-t border-oai-border bg-oai-bg-primary px-2 [overscroll-behavior:contain]">
    {handle.props.sheets.map((sheet, index) => <button key={sheet.name} type="button" role="tab" aria-selected={index === handle.props.active} tabIndex={index === handle.props.active ? 0 : -1} mix={[on('keydown', (event) => {
      let e = event as KeyboardEvent
      let next = e.key === 'ArrowRight' ? index + 1 : e.key === 'ArrowLeft' ? index - 1 : -1
      if (next >= 0 && next < handle.props.sheets.length) { e.preventDefault(); handle.props.select(next); document.querySelector<HTMLElement>(`[data-sheet-tab="${next}"]`)?.focus() }
    }), on('click', () => handle.props.select(index))]} data-sheet-tab={index} className={`rounded-lg px-3 py-2 text-xs text-oai-text-primary hover:bg-oai-bg-tertiary focus-visible:outline-2 focus-visible:outline-oai-selected ${index === handle.props.active ? 'bg-oai-bg-tertiary font-semibold' : 'font-normal'}`}>{sheet.name}</button>)}
  </div>
}
