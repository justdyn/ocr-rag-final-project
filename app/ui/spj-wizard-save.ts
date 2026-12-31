import { routes } from '../routes.ts'
import type { ChatMessage, SpjOutput } from '../utils/chat-types.ts'
import { canAssignPhotoRole, matchPhotoRoles, photoGroupsForStores, type SpjEvidence, type SpjPhotoGroup } from '../utils/spj-photo-roles.ts'
import { spjDetailsFromFields, spjSuggestedSlotsFromFields, type SpjDetails } from './spj-package-fields.tsx'
import type { SpjDraftSerializable } from './spj-review-panel.tsx'
import { withoutOutOfRange } from './spj-wizard-stores.ts'

// The backend's locked-draft 409 is English; other 409s from the same route already read in Indonesian.
const confirmedDraft = 'Draft sudah dikonfirmasi dan dikunci. Unduh hasilnya dari percakapan; perubahan tidak bisa disimpan lagi.'
const readable = (message: string) => message === 'Draft already confirmed' ? confirmedDraft : message

export async function saveWizardDraft(draftId: string, payload: unknown, signal: AbortSignal) {
  const response = await fetch(routes.spj.update.href({ draftId }), {
    method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload), signal,
  })
  const result = await response.json().catch(() => ({})) as { detail?: unknown; error?: unknown; revision?: string }
  if (response.ok) return { revision: result.revision }
  const message = result.detail ?? result.error
  return { error: typeof message === 'string' ? readable(message) : 'Draft gagal disimpan.' }
}

export function outputValid(value: unknown): value is SpjOutput {
  if (!value || typeof value !== 'object') return false
  const output = value as Partial<SpjOutput>
  return typeof output.id === 'string' && Number.isInteger(output.version) && Array.isArray(output.files) &&
    output.files.length === 3 && output.files.every((file) =>
      file && ['xlsx', 'docx', 'pdf'].includes(file.kind) && typeof file.filename === 'string' && Number.isFinite(file.size))
}

export async function generateWizardOutput(draftId: string, payload: unknown, signal: AbortSignal) {
  let preview = await fetch(`${routes.spj.exportDraft.href({ draftId: draftId })}?preview=true&format=pdf`, {
    credentials: 'same-origin', signal: signal,
  })
  if (!preview.ok || !preview.headers.get('X-SPJ-Revision')) {
    let previewBody = await preview.json().catch(() => ({})) as { detail?: unknown }
    return { error: typeof previewBody.detail === 'string' ? readable(previewBody.detail) : 'Pratinjau PDF gagal dibuat.' }
  }
  let confirmed = await fetch(routes.spj.confirm.href({ draftId: draftId }), {
    method: 'POST', credentials: 'same-origin', headers: { 'X-SPJ-Revision': preview.headers.get('X-SPJ-Revision')! },
    signal: signal,
  })
  let confirmBody = await confirmed.json().catch(() => ({})) as { detail?: unknown }
  if (!confirmed.ok) {
    return { error: typeof confirmBody.detail === 'string' ? readable(confirmBody.detail) : 'Konfirmasi draft gagal.' }
  }
  let response = await fetch(routes.spjOutput.generate.href({ draftId: draftId }), {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload), signal: signal,
  })
  let result = await response.json().catch(() => ({})) as {
    error?: unknown; detail?: unknown; message?: { id?: unknown; content?: unknown; role?: unknown }; spj_output?: unknown
  }
  if (!response.ok) {
    return { error: typeof result.detail === 'string' ? readable(result.detail) :
      typeof result.error === 'string' ? readable(result.error) : 'Draft gagal dibuat. Periksa isian dan coba lagi.' }
  }
  if (typeof result.message?.id !== 'string' || typeof result.message.content !== 'string' ||
      result.message.role !== 'assistant' || !outputValid(result.spj_output)) {
    return { error: 'Respons draft tidak valid. Coba muat ulang percakapan.' }
  }
  return { message: {
    localId: result.message.id, messageId: result.message.id, role: 'assistant',
    content: result.message.content, sources: [], spj_output: result.spj_output,
  } satisfies ChatMessage }
}

// Editable wizard state derived from a stored draft: OCR rows first (with their OCR position), then manual rows.
export function wizardStateFromDraft(draft: SpjDraftSerializable) {
  const details = [spjDetailsFromFields(draft.fields), ...((draft.fields.additional_spby ?? []) as SpjDetails[])]
  const stored = draft.fields.lines ?? []
  const lines = [...stored.filter((line) => line.source !== 'manual').map((line, ocr_index) => ({ ...line, ocr_index })),
    ...stored.filter((line) => line.source === 'manual')].map(withoutOutOfRange)
  const evidence = (draft.fields.evidence ?? []) as SpjEvidence[]
  const selected = (draft.fields.evidence_ids ?? evidence.map((file) => file.id)) as string[]
  const roles = { ...((draft.fields.evidence_roles ?? {}) as Record<string, string>) }
  for (const file of evidence) {
    if (!canAssignPhotoRole(file, 'store_photo') && ['store_photo', 'goods_photo'].includes(roles[file.id])) roles[file.id] = 'receipt'
  }
  const groups = matchPhotoRoles(photoGroupsForStores((draft.fields.photo_groups ?? []) as SpjPhotoGroup[], details.length).map((group) => {
    const document = details[group.spby_index ?? 0]
    return {
      ...group,
      date: group.date ?? document?.date ?? draft.fields.date,
      program: group.program ?? document?.program ?? '',
      vendor: group.vendor ?? document?.payee ?? draft.fields.vendor ?? '',
    }
  }), roles)
  const notes = { ...((draft.fields.evidence_notes ?? {}) as Record<string, string>) }
  const lineProposals = draft.fields.line_proposals ?? []
  return { details, suggestedSlots: spjSuggestedSlotsFromFields(draft.fields), lines, evidence, selected, roles, groups, notes,
    lineProposals }
}
