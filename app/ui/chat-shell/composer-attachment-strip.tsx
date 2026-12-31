/**
 * In-pill attachment thumbnails. Owns progress re-renders so the composer
 * textarea is not updated on every XHR tick (Remix setup-scope isolation).
 * Hover-delete is draft-only — this strip is never used in conversation history.
 */
import { on, type Handle } from 'remix/component'

import {
  isActiveAttachmentStatus,
  type ComposerAttachment,
} from '../../utils/composer-attachments.ts'
import { Icon } from '../icons.tsx'
import { CircularProgress } from './circular-progress.tsx'
import {
  composerAttachStripStyle,
  composerThumbIconWrapStyle,
  composerThumbImgStyle,
  composerThumbOpenStyle,
  composerThumbOverlayStyle,
  composerThumbRemoveStyle,
  composerThumbStyle,
} from '../styles/chat-shell/composer-styles.ts'

export type AttachmentProgress = number | null

export type ComposerAttachmentStripProps = {
  attachments: ComposerAttachment[]
  progressOf: (localId: string) => AttachmentProgress
  bindTick: (tick: (() => void) | null) => void
  onRemove: (localId: string) => void
  onPreview: (localId: string, trigger: HTMLElement) => void
}

function thumbLabel(row: ComposerAttachment): string {
  if (row.status === 'failed') {
    return `${row.filename}: failed${row.error ? ` (${row.error})` : ''}`
  }
  if (row.status === 'ready') return `${row.filename}: ready`
  if (row.status === 'processing') return `${row.filename}: processing`
  if (row.status === 'uploading') return `${row.filename}: uploading`
  return `${row.filename}: pending`
}

export function ComposerAttachmentStrip(handle: Handle<ComposerAttachmentStripProps>) {
  handle.props.bindTick(() => handle.update())
  handle.signal.addEventListener('abort', () => {
    handle.props.bindTick(null)
  })

  return () => {
    let rows = handle.props.attachments
    if (rows.length === 0) return null

    return (
      <ul mix={composerAttachStripStyle} role="list" aria-label="Attached files">
        {rows.map((row) => {
          let progress = handle.props.progressOf(row.localId)
          let showRing = isActiveAttachmentStatus(row.status)
          // Always determinate: upload bytes + server ingestion stages are merged
          // into one 0..1 value by the composer (see overallAttachmentProgress).
          let indeterminate = false
          let fraction = progress ?? 0
          let percent = Math.round(fraction * 100)
          return (
            <li
              key={row.localId}
              className="shrink-0"
            >
              <div mix={composerThumbStyle} data-failed={row.status === 'failed' ? 'true' : 'false'}>
              <span className="sr-only">{thumbLabel(row)}</span>
              <button
                type="button"
                data-thumb-open=""
                aria-label={`Preview ${row.filename}`}
                mix={[
                  composerThumbOpenStyle,
                  on('click', (event) => handle.props.onPreview(row.localId, event.currentTarget)),
                ]}
              >
                {row.image && row.previewUrl ? (
                  <img src={row.previewUrl} alt="" mix={composerThumbImgStyle} />
                ) : (
                  <span mix={composerThumbIconWrapStyle} aria-hidden="true">
                    <Icon name="FileDocument" size={22} />
                  </span>
                )}
              </button>
              {showRing ? (
                <div
                  mix={composerThumbOverlayStyle}
                  role="progressbar"
                  data-progress={indeterminate ? 'indeterminate' : String(percent)}
                  aria-label={thumbLabel(row)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={indeterminate ? undefined : percent}
                >
                  <CircularProgress fraction={fraction} indeterminate={indeterminate} />
                </div>
              ) : null}
              <button
                type="button"
                data-thumb-remove=""
                aria-label={`Remove ${row.filename}`}
                mix={[
                  composerThumbRemoveStyle,
                  on('click', (event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    handle.props.onRemove(row.localId)
                  }),
                ]}
              >
                <Icon name="X" size={12} />
              </button>
              </div>
            </li>
          )
        })}
      </ul>
    )
  }
}
