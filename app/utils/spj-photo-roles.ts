/** SPJ photo slots/roles and the pure parts of attaching a photo. No UI, no network. */
import { MAX_UPLOAD_BYTES } from './file-errors.ts'

export type SpjEvidence = { id: string; name: string; receipt_hint?: boolean }
export type SpjEvidenceRole = 'receipt' | 'store_photo' | 'goods_photo'
export type SpjPhotoGroup = {
  date?: string
  program?: string
  vendor?: string
  store_photo?: string
  goods_photo?: string
}
export const photoSlots = [['store_photo', 'Foto Toko'], ['goods_photo', 'Foto Barang']] as const
export type SpjPhotoSlot = typeof photoSlots[number][0]

/** Clear any slot whose file no longer has that role (a receipt can never sit in a photo slot). */
export function matchPhotoRoles(groups: SpjPhotoGroup[], roles: Record<string, string>) {
  return groups.map((group) => ({
    ...group,
    store_photo: roles[group.store_photo ?? ''] === 'store_photo' ? group.store_photo : '',
    goods_photo: roles[group.goods_photo ?? ''] === 'goods_photo' ? group.goods_photo : '',
  }))
}

/** Client-side UX check only (server magic bytes are authoritative). Returns an error message or null. */
export function photoFileError(file: { name: string; size: number }): string | null {
  if (!/\.(png|jpe?g)$/i.test(file.name) || !file.size) return 'Pilih foto PNG atau JPEG yang dapat dibuka.'
  if (file.size > MAX_UPLOAD_BYTES) return 'Pilih foto berukuran maksimal 25 MiB.'
  return null
}

export type PhotoState = {
  evidence: SpjEvidence[]
  selected: string[]
  roles: Record<string, string>
  groups: SpjPhotoGroup[]
}

export function canAssignPhotoRole(evidence: SpjEvidence, role: SpjEvidenceRole): boolean {
  return !evidence.receipt_hint || role === 'receipt'
}

/** State after a photo was uploaded into `slot` of group `index`. */
export function withUploadedPhoto(
  state: PhotoState, uploaded: SpjEvidence, index: number, slot: SpjPhotoSlot,
): PhotoState {
  return {
    evidence: [...state.evidence, uploaded],
    selected: [...state.selected, uploaded.id],
    roles: { ...state.roles, [uploaded.id]: slot },
    groups: state.groups.map((group, current) => current === index ? { ...group, [slot]: uploaded.id } : group),
  }
}
