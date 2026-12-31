import { routes } from '../routes.ts'
import { withLineChange } from '../utils/spj-form-state.ts'
import type { SpjPhotoGroup } from '../utils/spj-photo-roles.ts'
import type { SpjDetails } from './spj-package-fields.tsx'
import type { SpjDraftSerializable, SpjLineItem } from './spj-review-panel.tsx'
import { wizardMotion } from './spj-wizard-motion.ts'

export const MAX_STORES = 50 // backend spby_index 0–49
const limits = { qty: [1_000_000, 'Qty', '1.000.000'], unit_price: [1_000_000_000, 'Harga satuan', '1.000.000.000'] } as const

export function lineInputId(position: number, key: 'qty' | 'unit_price') {
  return `spj-line-${position}-${key === 'qty' ? 'qty' : 'price'}`
}

function inRange(value: unknown, maximum: number) {
  return value == null || (Number.isInteger(value) && (value as number) >= 0 && (value as number) <= maximum)
}

/** Old drafts can hold OCR garbage such as a phone number as a price; it loads as blank ("Belum diisi"). */
export function withoutOutOfRange(line: SpjLineItem): SpjLineItem {
  const out = { ...line }
  for (const key of ['qty', 'unit_price'] as const) if (!inRange(out[key], limits[key][0])) out[key] = null
  return out
}

/** The same qty/price ranges the backend enforces, keyed by the row input id. */
export function lineValueErrors(lines: SpjLineItem[]) {
  const errors: Record<string, string> = {}
  lines.forEach((line, position) => {
    for (const key of ['qty', 'unit_price'] as const) {
      const [maximum, label, shown] = limits[key]
      if (!inRange(line[key], maximum)) errors[lineInputId(position, key)] = `${label} harus bilangan bulat 0 sampai ${shown}.`
    }
  })
  return errors
}

/** Backend 422 "Barang N (desc): Qty|Harga satuan ..." → the row input it belongs to. */
export function serverLineError(message: string) {
  const match = /^Barang (\d+) \(.*?\): (Qty|Harga satuan) /s.exec(message)
  return match ? { id: lineInputId(Number(match[1]) - 1, match[2] === 'Qty' ? 'qty' : 'unit_price'), message } : null
}

export function withStoreAdded(details: SpjDetails[], groups: SpjPhotoGroup[]) {
  const index = details.length
  const program = details[0]?.program ?? ''
  return { index, details: [...details, program ? { program } : {}],
    groups: [...groups, { spby_index: index, program, vendor: '', date: '' }] }
}

export function withStoreRemoved(details: SpjDetails[], groups: SpjPhotoGroup[], lines: SpjLineItem[], index: number) {
  const shift = <T extends { spby_index?: number }>(item: T): T =>
    (item.spby_index ?? 0) > index ? { ...item, spby_index: (item.spby_index ?? 0) - 1 } : item
  return {
    details: details.filter((_, position) => position !== index),
    groups: groups.filter((group) => group.spby_index !== index).map(shift),
    lines: lines.filter((line) => (line.spby_index ?? 0) !== index).map(shift),
  }
}

export async function reextractWizardDraft(draftId: string, revision: string | undefined, signal: AbortSignal) {
  const response = await fetch(routes.spj.reextract.href({ draftId }), {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision }), signal,
  })
  const body = await response.json().catch(() => ({})) as SpjDraftSerializable & { error?: unknown; detail?: unknown }
  if (!response.ok) {
    const message = body.detail ?? body.error
    throw new Error(typeof message === 'string' ? message : 'Nota gagal dibaca ulang.')
  }
  return body
}

export type StoreContext = {
  details: () => SpjDetails[]
  groups: () => SpjPhotoGroup[]
  lines: () => SpjLineItem[]
  set: (patch: { details?: SpjDetails[]; groups?: SpjPhotoGroup[]; lines?: SpjLineItem[] }) => void
  busy: () => boolean
  dialog: () => HTMLElement | null
  ask: (title: string, description: string, trigger: HTMLElement, confirm: () => void, submit?: () => Promise<void>) => void
  reextract: () => Promise<void>
  update: () => void
  queueTask: (task: () => void) => void
  save: () => void
}

export function storeActions(ctx: StoreContext) {
  function add() {
    if (ctx.busy() || ctx.details().length >= MAX_STORES) return
    const next = withStoreAdded(ctx.details(), ctx.groups())
    ctx.set(next)
    ctx.update()
    ctx.queueTask(() => {
      document.getElementById(`spj-shop-${next.index}-name`)?.focus()
      const section = ctx.dialog()?.querySelector<HTMLElement>(`[aria-labelledby="spj-store-${next.index}"]`)
      if (section) wizardMotion(section, { opacity: ['0', '1'], transform: ['translateY(4px)', 'none'] })
    })
    ctx.save()
  }
  function remove(index: number, trigger: HTMLElement) {
    if (ctx.busy() || index < 1) return
    const name = ctx.groups().find((group) => group.spby_index === index)?.vendor?.trim() || `Toko ${index + 1}`
    ctx.ask('Hapus toko?', `${name} dan barang manualnya akan dihapus dari draft SPJ.`, trigger, () => {
      ctx.set(withStoreRemoved(ctx.details(), ctx.groups(), ctx.lines(), index))
      ctx.update()
      ctx.queueTask(() => ctx.dialog()?.querySelector<HTMLElement>('[data-add-store] button')?.focus())
      ctx.save()
    })
  }
  function move(position: number, spby_index: number) {
    if (ctx.busy()) return
    ctx.set({ lines: withLineChange(ctx.lines(), position, { spby_index }) })
    ctx.update()
    ctx.save()
  }
  function reextract(trigger: HTMLElement) {
    if (ctx.busy()) return
    ctx.ask('Baca ulang nota?', 'Barang hasil OCR dan pembagian toko akan diganti. Barang manual tetap ada.',
      trigger, () => {}, ctx.reextract)
  }
  return { add, remove, move, reextract }
}
