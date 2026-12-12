import { Button } from './primitives/button.tsx'

import { SHELL_COPY } from '../utils/chat-shell-copy.ts'
import {
  spjReviewActionsStyle, spjReviewDownloadStyle, spjReviewHeaderStyle, spjReviewTitleStyle,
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
        <Button variant="primary"
          disabled={props.saving || props.confirming || props.previewing || props.uploading || props.editingSpby !== null || (props.isPackage && !props.dirty)}
          onClick={props.onSave}
        >
          {props.saving ? 'Saving…' : 'Save'}
        </Button>
      ) : null}
      {!props.confirmed ? (
        <Button variant="primary"
          disabled={props.confirming || props.saving || props.previewing || props.uploading || props.editingSpby !== null || props.belowThreshold || (props.isPackage && (props.dirty || !props.previewed))}
          onClick={props.onConfirm}
        >
          {props.confirming ? 'Confirming…' : SHELL_COPY.spjReviewConfirm}
        </Button>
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
        <Button variant="outline" disabled={props.dirty || props.saving || props.confirming || props.previewing || props.uploading || props.editingSpby !== null || props.belowThreshold}
          onClick={props.onPreview}>
          {props.previewing ? 'Menyiapkan PDF…' : 'Pratinjau PDF'}
        </Button>
      ) : null}
    </div>
  </div>
  )
}
