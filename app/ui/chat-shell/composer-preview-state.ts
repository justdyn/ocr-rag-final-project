import type { Handle } from 'remix/component'
import {
  attachmentKind,
  previewStateForRow,
  revokePreviewUrl,
  type AttachmentPreview,
  type AttachmentPreviewState,
  type ComposerAttachment,
} from '../../utils/composer-attachments.ts'

/** Popover preview for drafts the file reviewer does not take (PDF, TXT, MD). */
export function createComposerPreviewState(
  handle: Pick<Handle, 'update' | 'queueTask'>,
  getRow: (localId: string) => ComposerAttachment | undefined,
) {
  let previewState: AttachmentPreviewState | null = null
  let previewOpener: HTMLElement | null = null

  function openPreview(localId: string) {
    let row = getRow(localId)
    if (!row) return
    let next = previewStateForRow(row)
    if (!next) return
    previewOpener =
      typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null
    previewState = next
    handle.update()
    // Show synchronously in this click turn — a queued show loses the
    // popover="auto" light-dismiss race against the opening strip click.
    document.getElementById('composer-attachment-preview')?.showPopover()
    handle.queueTask(() => {
      let closeBtn = document.querySelector('#composer-attachment-preview [data-preview-close]')
      if (closeBtn instanceof HTMLElement) closeBtn.focus()
    })
  }

  function closePreview() {
    let state = previewState
    if (!state) return
    previewState = null
    if (state.owned) revokePreviewUrl(state.url)
    handle.update()
    let opener = previewOpener
    previewOpener = null
    if (opener && typeof document !== 'undefined' && opener.isConnected) {
      handle.queueTask(() => opener.focus())
    }
  }

  /** Derived from the live row so status changes reflect while open. */
  function previewView(): AttachmentPreview | null {
    let row = previewState && getRow(previewState.localId)
    if (!previewState || !row) return null
    return { filename: row.filename, kind: attachmentKind(row), url: previewState.url, status: row.status, error: row.error }
  }

  return { openPreview, closePreview, previewView, isPreviewing: (localId: string) => previewState?.localId === localId }
}
