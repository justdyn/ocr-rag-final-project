import { navigate, on, ref, type Handle } from 'remix/component'

import { routes } from '../routes.ts'
import { formatCurrency } from '../utils/format-currency.ts'
import { lockScroll, restoreFocus, trapTab } from '../utils/modal-focus.ts'
import { animateButtonPending } from '../utils/motion.ts'
import { buildSavePayload, computeLocalTotal, validateSpjStep } from '../utils/spj-form-state.ts'
import {
  canAssignPhotoRole, matchPhotoRoles, photoFileError, withUploadedPhoto,
  type SpjEvidenceRole, type SpjPhotoGroup, type SpjPhotoSlot,
} from '../utils/spj-photo-roles.ts'
import { spbyFields } from '../utils/spby-fields.ts'
import type { ChatMessage, SpjOutput } from '../utils/chat-types.ts'
import { attachSpjEvidence, spjDetailsFromFields, type SpjDetails } from './spj-package-fields.tsx'
import type { SpjDraftSerializable, SpjLineItem } from './spj-review-panel.tsx'
import { Icon } from './icons.tsx'
import {
  spjDraftAlertStyle, spjDraftBodyStyle, spjDraftDialogStyle, spjDraftFieldsStyle,
  spjDraftFooterStyle, spjDraftHeaderStyle, spjDraftLineStyle, spjDraftOverlayStyle,
  spjDraftStepNavStyle, spjDraftTabsStyle,
} from './styles/spj/spj-draft-stepper-styles.ts'

export type SpjDraftStepperProps = {
  draft: SpjDraftSerializable | null
  opener: HTMLElement | null
  onClose: () => void
  onGenerated: (message: ChatMessage) => void
}

const steps = ['Kegiatan', 'SPBY per toko', 'Foto & keterangan', 'Tinjau']

function outputValid(value: unknown): value is SpjOutput {
  if (!value || typeof value !== 'object') return false
  let output = value as Partial<SpjOutput>
  return typeof output.id === 'string' && Number.isInteger(output.version) && Array.isArray(output.files) &&
    output.files.length === 3 && output.files.every((file) =>
      file && ['xlsx', 'docx', 'pdf'].includes(file.kind) && typeof file.filename === 'string' && Number.isFinite(file.size))
}

export function SpjDraftStepper(handle: Handle<SpjDraftStepperProps>) {
  let initializedId = ''
  let step = 1
  let shopIndex = 0
  let details: SpjDetails[] = []
  let lines: SpjLineItem[] = []
  let evidence: { id: string; name: string; receipt_hint?: boolean }[] = []
  let selected: string[] = []
  let roles: Record<string, string> = {}
  let groups: SpjPhotoGroup[] = []
  let notes: Record<string, string> = {}
  let busy = false
  let uploading = false
  let initialPayload = ''
  let confirmingClose = false
  let closeDestination: string | undefined
  let cancelButton: HTMLButtonElement | null = null
  let notice: string | null = null
  let dialogEl: HTMLElement | null = null
  let overlayEl: HTMLElement | null = null
  let spinnerEl: HTMLElement | null = null
  let releaseScroll = () => {}
  let restoreInert: (() => void) | null = null
  let spinnerControls: { stop(): void } | null = null

  function syncDraft(draft: SpjDraftSerializable) {
    initializedId = draft.id
    step = 1
    shopIndex = 0
    details = [spjDetailsFromFields(draft.fields), ...((draft.fields.additional_spby ?? []) as SpjDetails[])]
    lines = (draft.fields.lines ?? []).map((line) => ({ ...line }))
    evidence = (draft.fields.evidence ?? []) as typeof evidence
    selected = (draft.fields.evidence_ids ?? evidence.map((file) => file.id)) as string[]
    roles = { ...((draft.fields.evidence_roles ?? {}) as Record<string, string>) }
    let initialGroups = (draft.fields.photo_groups ?? []) as SpjPhotoGroup[]
    groups = details.map((document, index) => ({
      ...(initialGroups[index] ?? {}),
      date: initialGroups[index]?.date ?? document.date ?? draft.fields.date,
      program: initialGroups[index]?.program ?? document.program ?? '',
      vendor: initialGroups[index]?.vendor ?? draft.fields.vendor ?? '',
    }))
    groups = matchPhotoRoles(groups, roles)
    notes = { ...((draft.fields.evidence_notes ?? {}) as Record<string, string>) }
    notice = null
    confirmingClose = false
    initialPayload = JSON.stringify(savePayload(draft))
  }

  function savePayload(draft: SpjDraftSerializable) {
    const documents = details.map((document, index) => ({
      ...document, vendor: groups[index]?.vendor?.trim() ?? '',
    }))
    return buildSavePayload({ isPackage: true, lines, revision: draft.revision, documents,
      selected, roles, groups: groups.map((group) => ({
        ...group, vendor: group.vendor?.trim() || draft.fields.vendor || '',
      })), notes })
  }

  function requestClose(destination?: string) {
    let draft = handle.props.draft
    if (!draft || busy || uploading || confirmingClose) return
    closeDestination = destination
    if (JSON.stringify(savePayload(draft)) === initialPayload) {
      close()
      return
    }
    confirmingClose = true
    handle.update()
    handle.queueTask(() => cancelButton?.focus())
  }

  function cancelClose() {
    confirmingClose = false
    closeDestination = undefined
    handle.update()
    handle.queueTask(() => dialogEl?.focus())
  }

  function close() {
    overlayEl?.removeAttribute('data-open')
    spinnerControls?.stop()
    spinnerControls = null
    releaseScroll()
    releaseScroll = () => {}
    restoreInert?.()
    restoreInert = null
    restoreFocus(handle.props.opener)
    handle.props.onClose()
    if (closeDestination) navigate(closeDestination)
  }

  function clearReplacedNote(previous: SpjPhotoGroup, next: SpjPhotoGroup) {
    let previousId = previous.store_photo || previous.goods_photo
    let nextId = next.store_photo || next.goods_photo
    if (previousId === nextId) return
    if (previousId) delete notes[previousId]
    if (nextId) delete notes[nextId]
  }

  async function uploadPhoto(file: File, index: number, slot: SpjPhotoSlot) {
    let draft = handle.props.draft
    if (!draft || uploading) return
    notice = photoFileError(file)
    if (notice) {
      handle.update()
      return
    }
    uploading = true
    handle.update()
    try {
      let url = URL.createObjectURL(file)
      try {
        let image = new Image()
        image.src = url
        await image.decode().catch(() => { throw new Error('Foto tidak dapat dibuka. Pilih foto lain.') })
      } finally {
        URL.revokeObjectURL(url)
      }
      if (handle.signal.aborted) return
      let uploaded = await attachSpjEvidence(file, draft.knowledge_id)
      if (handle.signal.aborted) return
      let next = withUploadedPhoto({ evidence, selected, roles, groups }, uploaded, index, slot)
      clearReplacedNote(groups[index], next.groups[index])
      ;({ evidence, selected, roles, groups } = next)
    } catch (error) {
      notice = error instanceof Error ? error.message : 'Unggah bukti gagal.'
    } finally {
      uploading = false
      if (!handle.signal.aborted) handle.update()
    }
  }

  function validate(targetStep: number): boolean {
    let error = validateSpjStep(targetStep, details, lines, groups, roles)
    if (error) {
      notice = error
      handle.update()
      return false
    }
    notice = null
    return true
  }

  function next() {
    if (!validate(step)) return
    step = Math.min(4, step + 1)
    handle.update()
  }

  function previous() {
    notice = null
    step = Math.max(1, step - 1)
    handle.update()
  }

  async function generate() {
    for (let current = 1; current <= 3; current++) if (!validate(current)) { step = current; handle.update(); return }
    let draft = handle.props.draft
    if (!draft || busy) return
    busy = true
    notice = null
    handle.update()
    handle.queueTask(() => { if (spinnerEl) spinnerControls = animateButtonPending(spinnerEl) })
    try {
      let response = await fetch(routes.spjOutput.generate.href({ draftId: draft.id }), {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(savePayload(draft)), signal: handle.signal,
      })
      let result = await response.json().catch(() => ({})) as {
        error?: unknown; detail?: unknown; message?: { id?: unknown; content?: unknown; role?: unknown }; spj_output?: unknown
      }
      if (!response.ok) {
        notice = typeof result.detail === 'string' ? result.detail :
          typeof result.error === 'string' ? result.error : 'Draft gagal dibuat. Periksa isian dan coba lagi.'
        return
      }
      if (typeof result.message?.id !== 'string' || typeof result.message.content !== 'string' ||
          result.message.role !== 'assistant' || !outputValid(result.spj_output)) {
        notice = 'Respons draft tidak valid. Coba muat ulang percakapan.'
        return
      }
      handle.props.onGenerated({
        localId: result.message.id, messageId: result.message.id, role: 'assistant',
        content: result.message.content, sources: [], spj_output: result.spj_output,
      })
      close()
    } catch {
      if (!handle.signal.aborted) notice = 'Draft gagal dibuat. Periksa koneksi lalu coba lagi.'
    } finally {
      busy = false
      spinnerControls?.stop()
      spinnerControls = null
      if (!handle.signal.aborted) handle.update()
    }
  }

  if (typeof window !== 'undefined') {
    let keydown = (event: KeyboardEvent) => {
      if (!handle.props.draft) return
      if (event.key === 'Escape') {
        event.preventDefault()
        if (confirmingClose) cancelClose()
        else requestClose()
        return
      }
      if (dialogEl) trapTab(event, dialogEl)
    }
    window.addEventListener('keydown', keydown)
    handle.signal.addEventListener('abort', () => {
      window.removeEventListener('keydown', keydown)
      releaseScroll()
      restoreInert?.()
      spinnerControls?.stop()
    })
  }

  return () => {
    let draft = handle.props.draft
    if (!draft) return null
    if (draft.id !== initializedId) {
      syncDraft(draft)
      handle.queueTask(() => {
        if (!handle.props.draft) return
        releaseScroll = lockScroll()
        let siblings = overlayEl?.parentElement ? Array.from(overlayEl.parentElement.children).filter((el) => el !== overlayEl) : []
        let previous = siblings.map((el) => (el as HTMLElement).inert)
        siblings.forEach((el) => { (el as HTMLElement).inert = true })
        restoreInert = () => siblings.forEach((el, index) => { (el as HTMLElement).inert = previous[index] })
        dialogEl?.focus()
        overlayEl?.setAttribute('data-open', 'true')
      })
    }
    let selectedLines = lines.filter((line) => (line.spby_index ?? 0) === shopIndex)
    let total = computeLocalTotal(selectedLines, true, selected)
    let activityFields = [
      { key: 'activity', label: 'Nama kegiatan' }, { key: 'program', label: 'Program studi' },
    ] as const
    let detailsFields = details.flatMap((document, index) => spbyFields.map(([key, label]) => ({ document, index, key, label })))

    return (
      <div mix={[spjDraftOverlayStyle, ref((node) => { overlayEl = node as HTMLElement }),
        on<HTMLDivElement, 'click'>('click', (event) => { if (event.target === overlayEl) requestClose() })]}>
        <section role="dialog" aria-modal="true" aria-labelledby={confirmingClose ? 'spj-discard-title' : 'spj-stepper-title'} tabIndex={-1}
          data-lenis-prevent="" mix={[spjDraftDialogStyle, ref((node) => { dialogEl = node as HTMLElement })]}>
          {confirmingClose ? <>
            <div mix={spjDraftBodyStyle}><h2 id="spj-discard-title">Tutup tanpa menyimpan?</h2></div>
            <footer mix={spjDraftFooterStyle}>
              <button type="button" mix={[ref((node) => { cancelButton = node as HTMLButtonElement }), on('click', cancelClose)]}>Batal</button>
              <button type="button" mix={on('click', close)}>Tutup</button>
            </footer>
          </> : <>
          <header mix={spjDraftHeaderStyle}>
            <div><h2 id="spj-stepper-title">Buat draft SPJ</h2>
              <a href={routes.spj.review.href({ draftId: draft.id })} mix={on('click', (event) => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                event.preventDefault()
                requestClose(routes.spj.review.href({ draftId: draft.id }))
              })}>Buka halaman penuh</a>
            </div>
            <button type="button" aria-label="Tutup dialog" disabled={busy || uploading} mix={on('click', () => requestClose())}><Icon name="X" size={20} /></button>
          </header>
          <nav aria-label="Langkah draft SPJ" mix={spjDraftStepNavStyle}>
            {steps.map((label, index) => <button type="button" disabled={busy || uploading} aria-current={step === index + 1 ? 'step' : undefined}
              mix={on('click', () => { if (index + 1 < step) { step = index + 1; notice = null; handle.update() } })}>
              {index + 1}. {label}
            </button>)}
          </nav>
          <div data-lenis-prevent="" mix={spjDraftBodyStyle}>
            {step === 1 ? <section aria-labelledby="spj-stepper-activity">
              <h3 id="spj-stepper-activity">Kegiatan</h3>
              <div mix={spjDraftFieldsStyle}>{activityFields.map(({ key, label }) => <label>{label}
                <input value={details[0]?.[key] ?? ''} required maxLength={1000}
                  mix={on('input', (event) => {
                    details[0] = { ...details[0], [key]: event.currentTarget.value }
                    if (key === 'program') groups = groups.map((group) => ({ ...group, program: event.currentTarget.value }))
                    handle.update()
                  })} />
              </label>)}</div>
            </section> : null}
            {step === 2 ? <section aria-labelledby="spj-stepper-spby">
              <h3 id="spj-stepper-spby">SPBY per toko</h3>
              <div role="tablist" aria-label="Toko" mix={spjDraftTabsStyle}>
                {details.map((document, index) => <button type="button" role="tab" aria-selected={shopIndex === index}
                  aria-controls="spj-shop-panel" mix={on('click', () => { shopIndex = index; notice = null; handle.update() })}>
                  {groups[index]?.vendor?.trim() || `Toko ${index + 1}`}
                </button>)}
              </div>
              <div id="spj-shop-panel" role="tabpanel" aria-label={groups[shopIndex]?.vendor || `Toko ${shopIndex + 1}`}>
                <div mix={spjDraftFieldsStyle}>
                  <label>Nama toko<input value={groups[shopIndex]?.vendor ?? ''} maxLength={1000}
                    mix={on('input', (event) => { groups[shopIndex] = { ...groups[shopIndex], vendor: event.currentTarget.value }; handle.update() })} /></label>
                  {detailsFields.filter((field) => field.index === shopIndex).map(({ key, label }) => <label>{label}
                    <input value={details[shopIndex]?.[key] ?? ''} required maxLength={1000}
                      mix={on('input', (event) => { details[shopIndex] = { ...details[shopIndex], [key]: event.currentTarget.value }; handle.update() })} />
                  </label>)}
                </div>
                {selectedLines.map((line) => {
                  let index = lines.indexOf(line)
                  return <div key={index} mix={spjDraftLineStyle}>
                    <label>Deskripsi<input value={line.desc}
                      mix={on('input', (event) => { lines[index] = { ...line, desc: event.currentTarget.value }; handle.update() })} /></label>
                    <label>Qty<input type="number" min="0" step="1" inputMode="numeric" value={line.qty}
                      mix={on('input', (event) => { lines[index] = { ...line, qty: Number.parseInt(event.currentTarget.value, 10) || 0 }; handle.update() })} /></label>
                    <label>Harga satuan<input type="number" min="0" step="1" inputMode="numeric" value={line.unit_price}
                      mix={on('input', (event) => { lines[index] = { ...line, unit_price: Number.parseInt(event.currentTarget.value, 10) || 0 }; handle.update() })} /></label>
                  </div>
                })}
                <p aria-live="polite">Estimasi total: <strong>{formatCurrency(total, draft.fields.currency || 'IDR')}</strong></p>
              </div>
            </section> : null}
            {step === 3 ? <section aria-labelledby="spj-stepper-photos">
              <h3 id="spj-stepper-photos">Foto & keterangan</h3>
              <div mix={spjDraftFieldsStyle}>
                {evidence.map((file) => {
                  let role = roles[file.id] ?? 'receipt'
                  return <div>
                    <label>{file.name}<select disabled={file.receipt_hint || uploading}
                      mix={on('change', (event) => {
                        let nextRole = event.currentTarget.value as SpjEvidenceRole
                        if (!canAssignPhotoRole(file, nextRole)) return
                        roles[file.id] = nextRole
                        groups = matchPhotoRoles(groups, roles)
                        handle.update()
                      })}>
                      <option value="receipt" selected={role === 'receipt'}>Nota</option>
                      {!file.receipt_hint ? <>
                        <option value="store_photo" selected={role === 'store_photo'}>Foto toko</option>
                        <option value="goods_photo" selected={role === 'goods_photo'}>Foto barang</option>
                      </> : null}
                    </select></label>
                  </div>
                })}
                {groups.map((group, index) => <div>
                  <strong>{group.vendor || `Toko ${index + 1}`}</strong>
                  {(['store_photo', 'goods_photo'] as const).map((slot) => {
                    let label = slot === 'store_photo' ? 'Foto toko' : 'Foto barang'
                    return <div key={slot}>
                      <label>{label}
                        <select disabled={uploading} mix={on('change', (event) => {
                          let nextGroup = { ...group, [slot]: event.currentTarget.value }
                          clearReplacedNote(group, nextGroup)
                          groups[index] = nextGroup
                          handle.update()
                        })}>
                          <option value="" selected={!group[slot]}>Pilih file</option>
                          {evidence.filter((file) => roles[file.id] === slot && canAssignPhotoRole(file, slot)).map((file) =>
                            <option key={file.id} value={file.id} selected={file.id === group[slot]}>{file.name}</option>)}
                        </select>
                      </label>
                      <label>Pilih foto
                        <input type="file" aria-label={`Pilih foto — ${label}`} accept="image/png,image/jpeg" disabled={uploading}
                          mix={on('change', (event) => {
                            let file = event.currentTarget.files?.[0]
                            event.currentTarget.value = ''
                            if (file) void uploadPhoto(file, index, slot)
                          })} />
                      </label>
                    </div>
                  })}
                  {(() => {
                    let noteId = group.store_photo || group.goods_photo
                    return <label>Keterangan<textarea rows={2} maxLength={1000} disabled={!noteId}
                      value={notes[noteId ?? ''] ?? ''} mix={on('input', (event) => {
                        if (noteId) notes[noteId] = event.currentTarget.value
                        handle.update()
                      })} />{!noteId ? <small>Unggah foto untuk mengisi keterangan.</small> : null}</label>
                  })()}
                </div>)}
              </div>
              <p role="status">{uploading ? 'Mengunggah bukti…' : ''}</p>
            </section> : null}
            {step === 4 ? <section aria-labelledby="spj-stepper-review">
              <h3 id="spj-stepper-review">Tinjau</h3>
              {details.map((document, index) => {
                let shopLines = lines.filter((line) => (line.spby_index ?? 0) === index)
                return <section key={index}>
                  <h4>{groups[index]?.vendor || draft.fields.vendor || `Toko ${index + 1}`}</h4>
                  <p>{document.activity || 'Nama kegiatan belum diisi'} · {document.program || 'Program studi belum diisi'}</p>
                  <ul>{shopLines.map((line) => <li>{line.desc}: {line.qty} × {formatCurrency(line.unit_price, draft.fields.currency || 'IDR')}</li>)}</ul>
                  <p>Estimasi total: {formatCurrency(computeLocalTotal(shopLines, true, selected), draft.fields.currency || 'IDR')}</p>
                  <p>Foto toko: {evidence.find((file) => file.id === groups[index]?.store_photo)?.name || 'Belum dipilih'}</p>
                  <p>Foto barang: {evidence.find((file) => file.id === groups[index]?.goods_photo)?.name || 'Belum dipilih'}</p>
                  {(() => { let noteId = groups[index]?.store_photo || groups[index]?.goods_photo
                    return noteId && notes[noteId] ? <p>Keterangan: {notes[noteId]}</p> : null })()}
                </section>
              })}
            </section> : null}
          </div>
          {notice ? <p role="alert" mix={spjDraftAlertStyle}>{notice}</p> : null}
          <footer mix={spjDraftFooterStyle}>
            <button type="button" disabled={step === 1 || busy || uploading} mix={on('click', previous)}>Kembali</button>
            {step < 4 ? <button type="button" data-primary="" disabled={busy || uploading} mix={on('click', next)}>Lanjut</button> :
              <button type="button" data-primary="" disabled={busy} mix={on('click', () => { void generate() })}>
                <span>Buat draft</span><span aria-hidden="true" hidden={!busy}
                  mix={ref((node) => { spinnerEl = node as HTMLElement })}>◌</span>
              </button>}
          </footer>
          </>}
        </section>
      </div>
    )
  }
}
