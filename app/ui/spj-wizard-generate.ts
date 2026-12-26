import type { SpjPhotoGroup } from '../utils/spj-photo-roles.ts'
import type { SpjDetails } from './spj-package-fields.tsx'
import type { SpjLineItem } from './spj-review-panel.tsx'
import { wizardMissing } from './spj-wizard-errors.ts'

// Validation blocks only generation; every missing field is listed with the step that owns it.
export function generateGate(details: SpjDetails[], lines: SpjLineItem[], groups: SpjPhotoGroup[], roles: Record<string, string>) {
  const missing = wizardMissing(details, lines, groups, roles)
  return {
    missing,
    errors: Object.fromEntries(missing.map(({ id, message }) => [id, message])),
    steps: [...new Set(missing.map(({ step }) => step))],
  }
}

export function showMissingList(dialog: HTMLElement | null) {
  const body = dialog?.querySelector<HTMLElement>('[data-spj-body]')
  if (body) body.scrollTop = 0
  document.getElementById('spj-missing')?.focus({ preventScroll: true })
}
