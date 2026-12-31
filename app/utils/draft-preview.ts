import { isImageAttachmentName, type ComposerAttachment } from './composer-attachments.ts'
import type { PreviewCandidate } from './file-preview-types.ts'

export const DRAFT_PREVIEW_PREFIX = 'draft:'

export function isDraftPreviewId(id: string | null): boolean {
  return id?.startsWith(DRAFT_PREVIEW_PREFIX) ?? false
}

export function draftPreviewCandidates(rows: ComposerAttachment[]): PreviewCandidate[] {
  return rows.flatMap((row) => row.previewUrl && isImageAttachmentName(row.filename)
    ? [{ id: DRAFT_PREVIEW_PREFIX + row.localId, filename: row.filename, kind: 'image' as const, src: row.previewUrl, draft: { fileId: row.fileId } }]
    : [])
}

export function mergePreviewCandidates(sent: PreviewCandidate[], drafts: PreviewCandidate[]): PreviewCandidate[] {
  return [...sent, ...drafts]
}

export function sameDraftCandidates(a: PreviewCandidate[], b: PreviewCandidate[]): boolean {
  return a.length === b.length && a.every((item, index) => {
    let other = b[index]!
    return item.id === other.id && item.src === other.src && item.draft?.fileId === other.draft?.fileId
  })
}

/** Where the reviewer goes when its open draft leaves the strip: the sent copy after Send, else closed. */
export function resolveVanishedDraft(
  openId: string | null,
  fileId: string | null,
  sentCandidates: PreviewCandidate[],
): { action: 'switch'; id: string } | { action: 'close' } {
  if (fileId && isDraftPreviewId(openId) && sentCandidates.some((item) => item.id === fileId)) return { action: 'switch', id: fileId }
  return { action: 'close' }
}
