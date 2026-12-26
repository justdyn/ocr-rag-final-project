/** Pure SPJ review form logic shared by the Review page and (later) the chat dialog. No UI. */
import { spbyFields } from './spby-fields.ts'

type Line = { qty?: number | null; unit_price?: number | null; included?: boolean; spby_index?: number; file_id?: unknown }
type Document = Record<string, string | undefined>

/** A line counts when not excluded and, in package mode, its evidence file is still selected. */
export function isLineIncluded(line: Line, isPackage: boolean, selected: string[]): boolean {
  return line.included !== false && (typeof line.file_id !== 'string' || !isPackage || selected.includes(line.file_id))
}

/**
 * DISPLAY-ONLY running total (qty x unit price of included lines) for instant feedback while editing.
 * The server recomputes totals and is authoritative; never send or persist this value.
 */
export function computeLocalTotal<L extends Line>(lines: L[], isPackage: boolean, selected: string[]): number {
  return lines.reduce((sum, line) =>
    sum + (isLineIncluded(line, isPackage, selected) ? (line.qty || 0) * (line.unit_price || 0) : 0), 0)
}

/** Move one line to another SPBY (`change.spby_index`). */
export function withLineChange<L extends Line>(lines: L[], index: number, change: Pick<Line, 'spby_index'>): L[] {
  return lines.map((line, current) => index === current ? { ...line, ...change } : line)
}

/** Index of the first SPBY missing a required header field, or -1. */
export function findIncompleteSpby(documents: Document[]): number {
  return documents.findIndex((document) => spbyFields.some(([key]) => !document[key]?.trim()))
}

/** Index of the first SPBY with no included transaction, or -1. */
export function findSpbyWithoutTransactions(
  documents: Document[], lines: Line[], isPackage: boolean, selected: string[],
): number {
  return documents.findIndex((_, index) =>
    !lines.some((line) => (line.spby_index ?? 0) === index && isLineIncluded(line, isPackage, selected)))
}

export function validateSpjStep(
  step: number,
  details: Document[],
  lines: Line[],
  groups: { store_photo?: string; goods_photo?: string }[],
  roles: Record<string, string>,
): string | null {
  if (step === 1 && (!details[0]?.activity?.trim() || !details[0]?.program?.trim())) {
    return 'Lengkapi nama kegiatan dan program studi.'
  }
  if (step === 2) {
    let incomplete = findIncompleteSpby(details)
    if (incomplete >= 0) return `Lengkapi data SPBY ${incomplete + 1}.`
    let empty = findSpbyWithoutTransactions(details, lines, false, [])
    if (empty >= 0) return `Pilih minimal satu transaksi untuk SPBY ${empty + 1}.`
  }
  if (step === 3 && groups.some((group) =>
    !group.store_photo || roles[group.store_photo] !== 'store_photo' ||
    !group.goods_photo || roles[group.goods_photo] !== 'goods_photo')) {
    return 'Pilih foto toko dan foto barang untuk setiap toko.'
  }
  return null
}

export type SavePayloadInput<L, D, G> = {
  isPackage: boolean
  lines: L[]
  revision?: string
  documents: D[]
  selected: string[]
  roles: Record<string, string>
  groups: G[]
  notes?: Record<string, string>
}

/** Body of the draft PATCH. Package drafts send the whole form; plain drafts send only lines. */
export function buildSavePayload<L, D, G>(input: SavePayloadInput<L, D, G>) {
  if (!input.isPackage) return { lines: input.lines }
  return {
    lines: input.lines, revision: input.revision, details: input.documents[0],
    additional_spby: input.documents.slice(1), evidence_ids: input.selected,
    evidence_roles: input.roles, photo_groups: input.groups, evidence_notes: input.notes,
  }
}
