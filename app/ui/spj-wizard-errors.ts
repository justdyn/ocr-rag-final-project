import { spbyFields } from '../utils/spby-fields.ts'
import type { SpjLineItem } from './spj-review-panel.tsx'
import type { SpjDetails } from './spj-package-fields.tsx'
import type { SpjPhotoGroup } from '../utils/spj-photo-roles.ts'
import { lineValueErrors } from './spj-wizard-stores.ts'

export function wizardErrors(step: number, details: SpjDetails[], lines: SpjLineItem[], groups: SpjPhotoGroup[], roles: Record<string, string>) {
  const errors: Record<string, string> = {}
  const requireValue = (id: string, label: string, value?: string) => {
    if (!value?.trim()) errors[id] = `${label} wajib diisi.`
  }
  if (step === 1) {
    requireValue('spj-activity-activity', 'Nama kegiatan', details[0]?.activity)
    requireValue('spj-activity-program', 'Program studi', details[0]?.program)
  }
  if (step === 2) Object.assign(errors, lineValueErrors(lines))
  if (step === 2) details.forEach((document, index) => {
    for (const [key, label] of spbyFields) requireValue(`spj-shop-${index}-${key}`, label, document[key])
    if (!lines.some((line) => (line.spby_index ?? 0) === index && line.included !== false))
      errors[`spj-store-${index}-items`] = 'Sertakan minimal satu barang.'
  })
  if (step === 3) groups.forEach((group, index) => {
    for (const [slot, label] of [['store_photo', 'foto toko'], ['goods_photo', 'foto barang']] as const) {
      const file = group[slot]
      if (!file || roles[file] !== slot) errors[`spj-photo-${index}-${slot}`] = `Pilih ${label}.`
    }
  })
  return errors
}

export type WizardMissing = { id: string; message: string; step: number }

export function wizardMissing(details: SpjDetails[], lines: SpjLineItem[], groups: SpjPhotoGroup[], roles: Record<string, string>) {
  return [1, 2, 3].flatMap((step) => Object.entries(wizardErrors(step, details, lines, groups, roles))
    .map(([id, message]): WizardMissing => ({ id, message, step })))
}
