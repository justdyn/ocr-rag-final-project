import {
  clientEntry,
  on,
  ref,
  type Handle,
  type SerializableProps,
  type SerializableValue,
  css,
} from 'remix/component'
import { animate } from 'framer-motion/dom'
import { renderSpbyDocuments, spbyFields } from './spby-form.tsx'
import { SpjRevisionPanel } from './spj-revision-panel.tsx'
import { routes } from '../routes.ts'
import {
  attachSpjEvidence, matchPhotoRoles, spjDetailsFromFields, spjPackageFields,
  type SpjDetails, type SpjEvidence, type SpjPhotoGroup,
} from './spj-package-fields.tsx'
import { SHELL_COPY } from '../utils/chat-shell-copy.ts'
import {
  spjReviewRootStyle, spjReviewWorkspaceStyle,
  spjReviewHeaderStyle,
  spjReviewTitleStyle,
  spjReviewActionsStyle,
  spjReviewConfirmStyle,
  spjReviewDownloadStyle,
  spjReviewTableStyle,
  spjReviewHeaderRowStyle,
  spjReviewRowStyle,
  spjReviewCellDescStyle,
  spjReviewDescStyle,
  spjReviewCellNumberStyle,
  spjReviewTotalStyle,
  spjReviewTotalValueStyle,
  spjReviewEmptyStyle,
  spjReviewNoticeStyle,
} from './styles/spj/spj-review-styles.ts'
export interface SpjLineItem {
  desc: string
  qty: number
  unit_price: number
  line_total: number
  confidence?: number
  included?: boolean
  spby_index?: number
  [key: string]: SerializableValue
}
export interface SpjFields {
  vendor: string
  date: string
  currency: string
  lines: SpjLineItem[]
  confidence?: number
  below_threshold?: boolean
  [key: string]: SerializableValue
}
export interface SpjDraftSerializable extends SerializableProps {
  id: string
  knowledge_id: string
  conversation_id?: string | null
  fields: SpjFields
  document_total_computed: number
  confirmed: boolean
  revision?: string
  spby_summaries?: { total: number; terbilang: string }[]
}
export interface SpjReviewPanelProps extends SerializableProps {
  initialDraft: SpjDraftSerializable
}
const spjPdfPreviewStyle = css({
  width: '100%', height: 'min(68vh, 700px)', border: '1px solid var(--home-border)',
  borderRadius: '12px',
})
const spjReviewInputStyle = css({
  width: '100%',
  boxSizing: 'border-box',
  textAlign: 'right',
  padding: '4px 8px',
  background: 'transparent',
  border: '1px solid var(--home-border)',
  borderRadius: '4px',
  font: 'inherit',
  fontSize: '14px',
  lineHeight: '20px',
  color: 'var(--home-fg)',
  fontVariantNumeric: 'tabular-nums',
  '&:focus': { outline: 'none', borderColor: 'var(--home-fg)', boxShadow: '0 0 0 2px var(--home-surface)' },
})
export const SpjReviewPanel = clientEntry(
  import.meta.url,
  function SpjReviewPanel(handle: Handle<SpjReviewPanelProps>) {
    let draft = handle.props.initialDraft
    let confirming = false
    let saving = false
    let uploading = false
    let notice: string | null = null
    let ready = false
    let dirty = false
    let editingSpby: number | null = null
    let restoreSpbyFocus: number | null = null
    let previewRevision: string | null = null
    let previewed = false
    let previewing = false
    let previewUrl: string | null = null
    handle.signal.addEventListener('abort', () => { if (previewUrl) URL.revokeObjectURL(previewUrl) })
    const isPackage = Boolean(draft.conversation_id)
    const evidence = (draft.fields.evidence ?? []) as SpjEvidence[]
    let selected = (draft.fields.evidence_ids ?? evidence.map((file) => file.id)) as string[]
    let roles = (draft.fields.evidence_roles ?? {}) as Record<string, string>
    let groups = (draft.fields.photo_groups ?? [{
      date: draft.fields.date || '', vendor: draft.fields.vendor || '',
    }]) as SpjPhotoGroup[]
    if (!draft.confirmed) groups = matchPhotoRoles(groups, roles)
    let documents = [spjDetailsFromFields(draft.fields),
      ...((draft.fields.additional_spby ?? []) as SpjDetails[])]
    function markEdited() {
      dirty = true
      previewRevision = null
      previewed = false
      if (previewUrl) URL.revokeObjectURL(previewUrl)
      previewUrl = null
      handle.update()
    }
    async function handleConfirm() {
      if (draft.confirmed || confirming || saving || (isPackage && (dirty || !previewed))) return
      confirming = true
      notice = null
      handle.update()
      try {
        let res = await fetch(routes.spj.confirm.href({ draftId: draft.id }), {
          method: 'POST',
          headers: previewRevision ? { 'X-SPJ-Revision': previewRevision } : undefined,
          credentials: 'same-origin',
          signal: handle.signal,
        })
        if (!res.ok) {
          let error = await res.json().catch(() => ({}))
          notice = error.error ?? SHELL_COPY.spjReviewConfirmError
        } else {
          draft = (await res.json()) as SpjDraftSerializable
        }
      } catch {
        notice = SHELL_COPY.spjReviewConfirmError
      } finally {
        confirming = false
        if (!handle.signal.aborted) handle.update()
      }
    }
    async function handleSave(patch?: Record<string, unknown>, editedDocuments = documents) {
      if (draft.confirmed || saving || confirming || (patch && dirty)) return false
      saving = true
      notice = null
      handle.update()
      try {
        let lines = draft.fields?.lines ?? []
        let res = await fetch(routes.spj.update.href({ draftId: draft.id }), {
          method: 'PATCH',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch ?? (isPackage
            ? { lines, revision: draft.revision, details: editedDocuments[0], additional_spby: editedDocuments.slice(1),
                evidence_ids: selected, evidence_roles: roles, photo_groups: groups }
            : { lines })),
          signal: handle.signal,
        })
        if (!res.ok) {
          let error = await res.json().catch(() => ({}))
          notice = error.error ?? 'Failed to save changes.'
          return false
        } else {
          draft = (await res.json()) as SpjDraftSerializable
          if (isPackage) {
            documents = [spjDetailsFromFields(draft.fields), ...((draft.fields.additional_spby ?? []) as SpjDetails[])]
            roles = (draft.fields.evidence_roles ?? {}) as Record<string, string>
            groups = matchPhotoRoles((draft.fields.photo_groups ?? []) as SpjPhotoGroup[], roles)
            markEdited()
          }
          dirty = false
          return true
        }
      } catch {
        notice = 'Failed to save changes.'
        return false
      } finally {
        saving = false
        if (!handle.signal.aborted) handle.update()
      }
    }
    async function uploadEvidence(file: File) {
      if (uploading || dirty || !draft.conversation_id) return
      uploading = true
      notice = null
      handle.update()
      try {
        await attachSpjEvidence(file, draft.knowledge_id, draft.conversation_id)
        if (!handle.signal.aborted) window.location.reload()
      } catch (error) {
        notice = error instanceof Error ? error.message : 'Unggah bukti gagal.'
        uploading = false
        if (!handle.signal.aborted) handle.update()
      }
    }
    async function previewPackage(url: string) {
      const incomplete = documents.findIndex((document) => spbyFields.some(([key]) => !document[key]?.trim()))
      if (incomplete !== -1) {
        editingSpby = incomplete
        notice = 'Lengkapi data wajib SPBY sebelum membuat pratinjau.'
        handle.update()
        return
      }
      const noTransactions = documents.findIndex((_, index) =>
        !draft.fields.lines.some((line) => (line.spby_index ?? 0) === index && isIncluded(line)))
      if (noTransactions !== -1) {
        notice = `Tambahkan transaksi ke SPBY ${noTransactions + 1} sebelum membuat pratinjau.`
        handle.update()
        document.getElementById(`spby-document-${noTransactions}`)?.focus()
        return
      }
      previewing = true
      notice = null
      handle.update()
      try {
        const response = await fetch(url, { signal: handle.signal })
        if (!response.ok) {
          const error = await response.json().catch(() => ({}))
          notice = error.detail ?? error.error ?? 'Pratinjau SPJ gagal dimuat.'
          return
        }
        const pdf = await response.blob()
        if (handle.signal.aborted) return
        if (previewUrl) URL.revokeObjectURL(previewUrl)
        previewUrl = URL.createObjectURL(pdf)
        previewRevision = response.headers.get('X-SPJ-Revision')
        previewed = previewRevision !== null
      } catch {
        notice = 'Pratinjau SPJ gagal dimuat.'
      } finally {
        previewing = false
        if (!handle.signal.aborted) handle.update()
      }
    }
    function formatCurrency(value: number, currency: string): string {
      try {
        return new Intl.NumberFormat('id-ID', {
          style: 'currency',
          currency,
          minimumFractionDigits: 0,
          maximumFractionDigits: 0,
        }).format(value)
      } catch {
        return `${currency} ${value.toLocaleString('id-ID')}`
      }
    }
    function computeLocalTotal(): number {
      const lines = draft.fields?.lines ?? []
      return lines.reduce((sum, line) =>
        sum + (isIncluded(line) ? (line.qty || 0) * (line.unit_price || 0) : 0), 0)
    }
    function isIncluded(line: SpjLineItem) {
      return line.included !== false && (typeof line.file_id !== 'string' || !isPackage || selected.includes(line.file_id))
    }
    function updateLine(index: number, change: Pick<SpjLineItem, 'spby_index'>) {
      const lines = draft.fields.lines.map((line, current) => index === current ? { ...line, ...change } as SpjLineItem : line)
      draft.fields = { ...draft.fields, lines }
      markEdited()
    }
    function renderSpby() {
      const busy = !ready || saving || confirming || previewing || uploading
      return renderSpbyDocuments({
        documents: editingSpby === documents.length ? [...documents, {}] : documents,
        editing: editingSpby, locked: draft.confirmed, busy,
        restoreFocus: (index, element) => {
          if (restoreSpbyFocus !== index || !element) return
          restoreSpbyFocus = null
          element.focus()
        },
        summaries: draft.spby_summaries,
        format: (total) => formatCurrency(total, draft.fields.currency),
        edit: (index) => {
          restoreSpbyFocus = index === null ? editingSpby : null
          editingSpby = index
          handle.update()
        },
        save: (index, document) => handleSave(undefined, index === documents.length
          ? [...documents, document]
          : documents.map((row, i) => i === index ? document : row)),
        add: () => { editingSpby = documents.length; handle.update() },
        remove: () => {
          documents = documents.slice(0, -1)
          draft.fields = { ...draft.fields, lines: draft.fields.lines.map((line) =>
            (line.spby_index ?? 0) < documents.length ? line : { ...line, spby_index: 0 },
          ) }
          markEdited()
        },
      })
    }
    function renderLines() {
      let lines = draft.fields?.lines ?? []
      if (lines.length === 0) {
        return <p mix={spjReviewEmptyStyle}>{SHELL_COPY.spjReviewEmptyLines}</p>
      }
      const isEditing = !draft.confirmed
      return (
        <div mix={spjReviewTableStyle} role="table">
          <div mix={spjReviewHeaderRowStyle} role="row">
            <span role="columnheader">{SHELL_COPY.spjReviewColDesc}</span>
            <span role="columnheader" style={{ textAlign: 'right' }}>{SHELL_COPY.spjReviewColQty}</span>
            <span role="columnheader" style={{ textAlign: 'right' }}>{SHELL_COPY.spjReviewColUnitPrice}</span>
            <span role="columnheader" style={{ textAlign: 'right' }}>{SHELL_COPY.spjReviewColLineTotal}</span>
          </div>
          {lines.map((line, idx) => (
            <div key={idx} mix={spjReviewRowStyle} role="row">
              <div mix={spjReviewCellDescStyle} role="cell">
                <p mix={spjReviewDescStyle}>{line.desc}</p>
                {isPackage ? <span>Baris {idx + 1}{isIncluded(line) ? '' : ' · Dikecualikan'}</span> : null}
                {isPackage && documents.length > 1 ? (
                  <select aria-label={`SPBY untuk baris ${idx + 1}`} value={String(line.spby_index ?? 0)}
                    disabled={!isEditing || saving || confirming || previewing || uploading || editingSpby !== null}
                    mix={on('change', (event) => updateLine(idx, { spby_index: Number(event.currentTarget.value) }))}>
                    {documents.map((_, index) => <option key={index} value={String(index)}>SPBY {index + 1}</option>)}
                  </select>
                ) : null}
                {typeof line.file_id === 'string' ? (
                  <a href={routes.files.content.href({ fileId: line.file_id })}
                    target="_blank" rel="noreferrer">
                    Bukti{typeof line.page === 'number' ? ` · hlm. ${line.page}` : ''}
                  </a>
                ) : null}
              </div>
              {isEditing && !isPackage ? (
                <>
                  <input
                    type="number"
                    disabled={saving || confirming || previewing || uploading}
                    min="0"
                    step="1"
                    value={line.qty}
                    mix={[
                      spjReviewCellNumberStyle,
                      spjReviewInputStyle,
                      on('change', (event) => {
                        const val = Math.max(0, parseInt(event.currentTarget.value, 10) || 0)
                        const newLines = [...draft.fields.lines]
                        newLines[idx] = { ...newLines[idx], qty: val }
                        draft.fields = { ...draft.fields, lines: newLines }
                        markEdited()
                      }),
                    ]}
                  />
                  <input
                    type="number"
                    disabled={saving || confirming || previewing || uploading}
                    min="0"
                    step="1"
                    value={line.unit_price}
                    mix={[
                      spjReviewCellNumberStyle,
                      spjReviewInputStyle,
                      on('change', (event) => {
                        const val = Math.max(0, parseInt(event.currentTarget.value, 10) || 0)
                        const newLines = [...draft.fields.lines]
                        newLines[idx] = { ...newLines[idx], unit_price: val }
                        draft.fields = { ...draft.fields, lines: newLines }
                        markEdited()
                      }),
                    ]}
                  />
                  <p mix={spjReviewCellNumberStyle} role="cell" style={{ textAlign: 'right' }}>
                    {formatCurrency(line.qty * line.unit_price, draft.fields.currency)}
                  </p>
                </>
              ) : (
                <>
                  <p mix={spjReviewCellNumberStyle} role="cell" style={{ textAlign: 'right' }}>
                    {line.qty}
                  </p>
                  <p mix={spjReviewCellNumberStyle} role="cell" style={{ textAlign: 'right' }}>
                    {formatCurrency(line.unit_price, draft.fields.currency)}
                  </p>
                  <p mix={spjReviewCellNumberStyle} role="cell" style={{ textAlign: 'right' }}>
                    {formatCurrency(line.line_total, draft.fields.currency)}
                  </p>
                </>
              )}
            </div>
          ))}
          <div mix={spjReviewTotalStyle}>
            <span>{SHELL_COPY.spjReviewTotalLabel}</span>
            <span mix={spjReviewTotalValueStyle}>
              {formatCurrency(
                draft.confirmed ? draft.document_total_computed : computeLocalTotal(),
                draft.fields.currency
              )}
            </span>
          </div>
        </div>
      )
    }
    return () => {
      const belowThreshold = draft.fields?.below_threshold === true
      const showNotice = belowThreshold || notice
      const isEditing = !draft.confirmed
      const exportUrl = routes.spj.exportDraft.href({ draftId: draft.id })
      return (
        <div
          mix={[
            spjReviewRootStyle,
            ref((node) => {
              if (!node || ready) return
              ready = true
              handle.update()
              if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true) return
              const entrance = animate(node as HTMLElement, { y: [72, 0], opacity: [0, 1] }, {
                duration: 0.26,
                ease: 'easeOut',
              })
              handle.signal.addEventListener('abort', () => entrance.stop(), { once: true })
            }),
          ]}
          data-spj-review-panel=""
        >
          <div mix={spjReviewHeaderStyle}>
            <h1 mix={spjReviewTitleStyle}>Pratinjau paket</h1>
            <div mix={spjReviewActionsStyle}>
              {isEditing ? (
                <button
                  type="button"
                  disabled={saving || confirming || previewing || uploading || editingSpby !== null || (isPackage && !dirty)}
                  mix={[
                    spjReviewConfirmStyle,
                    on('click', () => {
                      void handleSave()
                    }),
                  ]}
                >
                  {saving ? 'Saving…' : 'Save'}
                </button>
              ) : null}
              {!draft.confirmed ? (
                <button
                  type="button"
                  disabled={confirming || saving || previewing || uploading || editingSpby !== null || belowThreshold || (isPackage && (dirty || !previewed))}
                  mix={[
                    spjReviewConfirmStyle,
                    on('click', () => {
                      void handleConfirm()
                    }),
                  ]}
                >
                  {confirming ? 'Confirming…' : SHELL_COPY.spjReviewConfirm}
                </button>
              ) : null}
              <a
                href={isPackage ? `${exportUrl}?format=pdf` : exportUrl}
                data-disabled={!draft.confirmed ? 'true' : 'false'}
                aria-disabled={!draft.confirmed}
                tabIndex={draft.confirmed ? undefined : -1}
                mix={spjReviewDownloadStyle}
              >
                {isPackage ? 'Unduh PDF' : SHELL_COPY.spjReviewDownload}
              </a>
              {isPackage && (draft.confirmed ? (
                <a href={`${exportUrl}?format=zip`} mix={spjReviewDownloadStyle}>Unduh ZIP</a>
              ) : (
                <button type="button" disabled={dirty || saving || confirming || previewing || uploading || editingSpby !== null || belowThreshold}
                  mix={[spjReviewDownloadStyle, on('click', () => { void previewPackage(`${exportUrl}?preview=true`) })]}>
                  {previewing ? 'Menyiapkan PDF…' : 'Pratinjau PDF'}
                </button>
              ))}
            </div>
          </div>
          {showNotice ? <p role="status" mix={spjReviewNoticeStyle}>{notice ?? SHELL_COPY.spjReviewLowConfidence}</p> : null}
          {isPackage && dirty ? <p role="status">Simpan perubahan untuk melihat pratinjau terbaru.</p> : null}
          {isPackage && !dirty && !previewed && !draft.confirmed && !belowThreshold
            ? <p role="status">Periksa pratinjau PDF sebelum mengonfirmasi paket.</p> : null}
          {previewUrl ? <iframe title="Pratinjau PDF SPJ" src={previewUrl} mix={spjPdfPreviewStyle} /> : null}
          {isPackage ? <div mix={spjReviewWorkspaceStyle}>
            <div>{renderSpby()}{!draft.confirmed ? <SpjRevisionPanel draftId={draft.id}
              blocked={dirty || saving || confirming || previewing || uploading || editingSpby !== null} apply={handleSave} /> : null}</div>
            <aside aria-label="Bukti dan dokumentasi">{spjPackageFields({
              evidence, selected, groups, roles,
              disabled: draft.confirmed || saving || confirming || previewing || uploading || editingSpby !== null,
              canUpload: !draft.confirmed, uploadDisabled: dirty,
              uploading,
              onUpload: (file) => { void uploadEvidence(file) },
              onSelect: (ids) => { selected = ids; markEdited() },
              onGroups: (items) => { groups = items; markEdited() },
              onRole: (id, role) => {
                roles = { ...roles, [id]: role }
                if (!role) delete roles[id]
                groups = matchPhotoRoles(groups, roles)
                markEdited()
              },
            })}</aside>
          </div> : null}
          {renderLines()}
        </div>
      )
    }
  },
)
