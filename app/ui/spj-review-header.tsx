import { on } from 'remix/component'

import { SHELL_COPY } from '../utils/chat-shell-copy.ts'
import {
  spjReviewActionsStyle, spjReviewConfirmStyle, spjReviewDownloadStyle, spjReviewHeaderStyle, spjReviewTitleStyle,
} from './styles/spj/spj-review-styles.ts'

export type SpjReviewHeaderProps = {
  isEditing: boolean
  isPackage: boolean
  confirmed: boolean
  belowThreshold: boolean
  dirty: boolean
  previewed: boolean
  previewing: boolean
  saving: boolean
  confirming: boolean
  uploading: boolean
  editingSpby: number | null
  exportUrl: string
  onSave: () => void
  onConfirm: () => void
  onPreview: () => void
}

/** Render-only title + Save / Confirm / download / preview bar for the SPJ review panel. */
export function renderSpjReviewHeader(props: SpjReviewHeaderProps) {
  return (
  <div mix={spjReviewHeaderStyle}>
    <h1 mix={spjReviewTitleStyle}>Pratinjau paket</h1>
    <div mix={spjReviewActionsStyle}>
      {props.isEditing ? (
        <button
          type="button"
          disabled={props.saving || props.confirming || props.previewing || props.uploading || props.editingSpby !== null || (props.isPackage && !props.dirty)}
          mix={[
            spjReviewConfirmStyle,
            on('click', props.onSave),
          ]}
        >
          {props.saving ? 'Saving…' : 'Save'}
        </button>
      ) : null}
      {!props.confirmed ? (
        <button
          type="button"
          disabled={props.confirming || props.saving || props.previewing || props.uploading || props.editingSpby !== null || props.belowThreshold || (props.isPackage && (props.dirty || !props.previewed))}
          mix={[
            spjReviewConfirmStyle,
            on('click', props.onConfirm),
          ]}
        >
          {props.confirming ? 'Confirming…' : SHELL_COPY.spjReviewConfirm}
        </button>
      ) : null}
      <a
        href={props.isPackage ? `${props.exportUrl}?format=pdf` : props.exportUrl}
        data-disabled={!props.confirmed ? 'true' : 'false'}
        aria-disabled={!props.confirmed}
        tabIndex={props.confirmed ? undefined : -1}
        mix={spjReviewDownloadStyle}
      >
        {props.isPackage ? 'Unduh PDF' : SHELL_COPY.spjReviewDownload}
      </a>
      {props.isPackage && props.confirmed ? (
        <a href={`${props.exportUrl}?format=zip`} mix={spjReviewDownloadStyle}>Unduh ZIP</a>
      ) : null}
      {props.isPackage ? (
        <button type="button" disabled={props.dirty || props.saving || props.confirming || props.previewing || props.uploading || props.editingSpby !== null || props.belowThreshold}
          mix={[spjReviewDownloadStyle, on('click', props.onPreview)]}>
          {props.previewing ? 'Menyiapkan PDF…' : 'Pratinjau PDF'}
        </button>
      ) : null}
    </div>
  </div>
  )
}
