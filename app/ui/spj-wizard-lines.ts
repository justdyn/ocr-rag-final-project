import type { SpjLineItem } from './spj-review-panel.tsx'
import { wizardMotion } from './spj-wizard-motion.ts'

export type LineContext = {
  lines: () => SpjLineItem[]
  busy: () => boolean
  draftKey: () => string
  hasDraft: () => boolean
  dialog: () => HTMLElement | null
  setExcluded: (index: number | null) => void
  clearError: (id: string) => void
  ask: (title: string, description: string, trigger: HTMLElement, confirm: () => void) => void
  update: () => void
  queueTask: (task: () => void) => void
  save: () => void
}

// OCR rows keep their original text in ocr_desc and get the "Diedit" marker once a value changes.
export function patchLine(line: SpjLineItem, patch: Partial<SpjLineItem>): SpjLineItem {
  if (line.source === 'manual') return { ...line, ...patch }
  const edited = ['desc', 'qty', 'unit_price', 'line_total'].some((key) => key in patch)
  return { ...line, ...patch, ...(edited ? { ocr_desc: line.ocr_desc ?? line.desc, edited: true } : {}) }
}

export function manualLine(spby_index: number): SpjLineItem {
  return { source: 'manual', desc: '', qty: null, unit_price: null, line_total: null, spby_index }
}

export function lineActions(ctx: LineContext) {
  function edit(index: number, patch: Partial<SpjLineItem>) {
    if (ctx.busy()) return
    const lines = ctx.lines()
    lines[index] = patchLine(lines[index], patch)
    ctx.clearError(`spj-store-${lines[index].spby_index ?? 0}-items`)
    ctx.update()
  }
  function add(spby_index: number) {
    if (ctx.busy()) return
    const lines = ctx.lines()
    const index = lines.length
    lines.push(manualLine(spby_index))
    ctx.clearError(`spj-store-${spby_index}-items`)
    ctx.update()
    ctx.queueTask(() => {
      document.getElementById(`spj-line-${index}-description`)?.focus()
      const row = document.getElementById(`spj-line-${index}`)
      if (row) wizardMotion(row, { opacity: ['0', '1'], transform: ['scale(0.98)', 'none'] })
    })
  }
  function remove(index: number, row: HTMLElement, trigger: HTMLElement) {
    if (ctx.busy()) return
    const line = ctx.lines()[index]
    if (line.source === 'manual') {
      const shop = line.spby_index ?? 0
      ctx.ask('Hapus barang?', `${line.desc || 'Barang ini'} akan dihapus dari draft SPJ.`, trigger, () => {
        wizardMotion(row, { opacity: ['1', '0'], transform: ['none', 'scale(0.98)'] }, () => {
          if (!ctx.hasDraft() || !row.isConnected) return
          ctx.lines().splice(index, 1)
          ctx.setExcluded(null)
          ctx.clearError(`spj-store-${shop}-items`)
          ctx.update()
          ctx.queueTask(() => ctx.dialog()?.querySelector<HTMLElement>(`[data-add-line="${shop}"] button`)?.focus())
          ctx.save()
        })
      })
      return
    }
    const removalDraft = ctx.draftKey()
    wizardMotion(row, { transform: ['none', 'scale(0.98)'], opacity: ['1', '0'] }, () => {
      if (ctx.draftKey() !== removalDraft) return
      ctx.setExcluded(index)
      edit(index, { included: false })
      ctx.queueTask(() => ctx.dialog()?.querySelector<HTMLElement>(`[data-restore-line="${index}"] button`)?.focus())
      ctx.save()
    })
  }
  function restore(index: number) {
    ctx.setExcluded(null)
    edit(index, { included: true })
    ctx.queueTask(() => {
      const row = document.getElementById(`spj-line-${index}`)
      if (!row) return
      row.querySelector('input')?.focus()
      wizardMotion(row, { transform: ['scale(0.98)', 'none'], opacity: ['0', '1'] })
    })
    ctx.save()
  }
  return { edit, add, remove, restore }
}
