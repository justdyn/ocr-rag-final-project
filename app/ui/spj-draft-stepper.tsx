import { Alert } from './primitives/alert.tsx'
import { Button, IconButton } from './primitives/button.tsx'
import { ConfirmDialog } from './primitives/confirm-dialog.tsx'
import { ToastStack } from './primitives/toast.tsx'
import { navigate, on, ref, type Handle } from 'remix/component'
import { routes } from '../routes.ts'
import { formatCurrency } from '../utils/format-currency.ts'
import { restoreFocus } from '../utils/modal-focus.ts'
import { COMPOSER_UPLOAD_CONCURRENCY } from '../utils/async-pool.ts'
import { buildSavePayload, computeLocalTotal } from '../utils/spj-form-state.ts'
import type { SpjEvidence, SpjPhotoGroup } from '../utils/spj-photo-roles.ts'
import type { ChatMessage } from '../utils/chat-types.ts'
import type { SpjDetails } from './spj-package-fields.tsx'
import type { SpjDraftSerializable, SpjLineItem, SpjLineProposal } from './spj-review-panel.tsx'
import { Icon } from './icons.tsx'
import { spjConfirmedBanner } from './spj-confirmed-banner.tsx'
import {
  spjDraftBodyStyle, spjDraftDialogStyle, spjDraftFooterStyle, spjDraftHeaderStyle, spjDraftOverlayStyle,
} from './styles/spj/spj-draft-stepper-styles.ts'

export type SpjDraftStepperProps = {
  draft: SpjDraftSerializable | null
  opener: HTMLElement | null
  onClose: () => void
  onGenerated: (message: ChatMessage) => void
}

import { wizardErrors, type WizardMissing } from './spj-wizard-errors.ts'
import { spjWizardPhotos } from './spj-wizard-photos.tsx'
import { spjWizardReview } from './spj-wizard-review.tsx'
import { activateWizard, spjWizardNav, wizardFooter } from './spj-wizard-nav.tsx'
import { wizardContext, wizardStores } from './spj-wizard-fields.tsx'
import { cancelWizardMotion } from './spj-wizard-motion.ts'
import { generateWizardOutput, saveWizardDraft, wizardStateFromDraft } from './spj-wizard-save.ts'
import { blanksHint, revealStep, wizardKeydown } from './spj-wizard-navigation.ts'
import { generateGate, showMissingList } from './spj-wizard-generate.ts'
import { lineActions } from './spj-wizard-lines.ts'
import { photoActions } from './spj-wizard-photo-actions.ts'
import { lineInputId, lineValueErrors, reextractWizardDraft, serverLineError, storeActions } from './spj-wizard-stores.ts'

export function SpjDraftStepper(handle: Handle<SpjDraftStepperProps>) {
  let initializedId = ''
  let step = 1
  let errors: Record<string, string> = {}
  let missing: WizardMissing[] = []
  let flagged = new Set<number>()
  let hint = ''
  let savedStatus = ''
  let revision: string | undefined
  let details: SpjDetails[] = []
  let suggestedSlots: Partial<Record<'activity' | 'program' | 'purpose' | 'mak', string>> = {}
  let lines: SpjLineItem[] = []
  let evidence: SpjEvidence[] = []
  let selected: string[] = []
  let roles: Record<string, string> = {}
  let groups: SpjPhotoGroup[] = []
  let notes: Record<string, string> = {}
  let lineProposals: SpjLineProposal[] = []
  let busy = false
  let saving: Promise<void> | null = null
  let uploading = 0
  let initialPayload = ''
  let confirmingClose = false
  let confirmation: { title: string; description: string; trigger: HTMLElement; confirm: () => void
    submit?: () => Promise<void>; confirmLabel?: string } | null = null
  let excludedLine: number | null = null
  let closeDestination: string | undefined
  let cancelButton: HTMLButtonElement | null = null
  let notice: string | null = null
  let dialogEl: HTMLElement | null = null
  let overlayEl: HTMLElement | null = null
  let releaseScroll = () => {}
  function syncDraft(draft: SpjDraftSerializable) {
    initializedId = draft.id
    step = 1
    errors = {}
    missing = []
    flagged = new Set()
    hint = ''
    revision = draft.revision
    savedStatus = ''
    ;({ details, suggestedSlots, lines, evidence, selected, roles, groups, notes, lineProposals } = wizardStateFromDraft(draft))
    notice = null
    confirmingClose = false
    confirmation = null
    excludedLine = null
    initialPayload = JSON.stringify(savePayload(draft))
  }
  function savePayload(draft: SpjDraftSerializable) {
    const documents = details.map((document, index) => ({
      ...document, vendor: groups.find((group) => group.spby_index === index)?.vendor?.trim() ?? '',
    }))
    return buildSavePayload({ isPackage: true, lines, revision, documents,
      selected, roles, groups: groups.map((group) => ({
        ...group, vendor: group.vendor?.trim() ?? '',
      })), notes })
  }
  function requestClose(destination?: string) {
    let draft = handle.props.draft
    if (!draft || busy || saving || uploading > 0 || confirmingClose) return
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
  function showOutputs() {
    close()
    let cards = document.querySelectorAll('[aria-label="SPJ output files"]')
    cards[cards.length - 1]?.scrollIntoView({ block: 'center' })
  }
  function close() {
    cancelWizardMotion(overlayEl)
    overlayEl?.removeAttribute('data-open')
    initializedId = ''
    releaseScroll()
    releaseScroll = () => {}
    restoreFocus(handle.props.opener)
    handle.props.onClose()
    if (closeDestination) navigate(closeDestination)
  }
  const photos = photoActions({
    state: () => ({ evidence, selected, roles, groups, notes }),
    set: (patch) => { ({ evidence = evidence, selected = selected, roles = roles, groups = groups, notes = notes } = patch) },
    knowledgeId: () => handle.props.draft!.knowledge_id,
    uploading: () => uploading,
    addUploading: (delta) => { uploading += delta },
    setNotice: (next) => { notice = next },
    clearError, resetErrors: () => { errors = {} }, ask: askToRemove, signal: handle.signal,
    update: () => handle.update(), queueTask: (task) => handle.queueTask(task), save: () => void saveDraft(),
  })
  function uploadPhoto(...args: Parameters<typeof photos.upload>) {
    return handle.props.draft ? photos.upload(...args) : Promise.resolve()
  }

  function clearError(id: string) {
    delete errors[id]
    savedStatus = ''
  }

  function invalidProps(id: string) {
    return {
      'aria-invalid': errors[id] ? true as const : undefined,
      'aria-describedby': errors[id] ? `${id}-error` : undefined,
    }
  }

  function go(target: number, nextHint = '') {
    cancelWizardMotion(dialogEl)
    const from = step
    step = target
    notice = null
    hint = nextHint
    handle.update()
    handle.queueTask(() => revealStep(dialogEl, from, target))
    void saveDraft()
  }

  function next() {
    const blanks = Object.keys(wizardErrors(step, details, lines, groups, roles)).length
    if (blanks) flagged.add(step)
    go(step + 1, blanksHint(step, blanks))
  }
  function previous() {
    go(step - 1)
  }
  function askToRemove(title: string, description: string, trigger: HTMLElement, confirm: () => void, submit?: () => Promise<void>) {
    confirmation = { title, description, trigger, confirm, submit, confirmLabel: submit ? 'Baca ulang' : undefined }
    handle.update()
  }
  // Out-of-range qty/price (client check or server 422): mark that row's input, then bring it into view.
  function showLineError(id: string, message: string) {
    errors[id] = message
    flagged.add(2)
    const from = step
    step = 2
    handle.update()
    handle.queueTask(() => {
      if (from !== 2) revealStep(dialogEl, from, 2)
      const field = document.getElementById(id)
      field?.scrollIntoView?.({ block: 'center' })
      field?.focus()
    })
  }
  const storeAction = storeActions({
    details: () => details, groups: () => groups, lines: () => lines,
    set: (patch) => { ({ details = details, groups = groups, lines = lines } = patch) },
    busy: () => busy, dialog: () => dialogEl, ask: askToRemove,
    update: () => handle.update(), queueTask: (task) => handle.queueTask(task), save: () => void saveDraft(),
    reextract: async () => {
      const draft = handle.props.draft
      if (!draft) return
      if (saving) await saving
      await saveDraft() // a pending edit must reach the server before its revision is used
      if (notice) throw new Error(notice)
      busy = true
      handle.update()
      try {
        const next = await reextractWizardDraft(draft.id, revision, handle.signal)
        ;({ details, suggestedSlots, lines, evidence, selected, roles, groups, notes, lineProposals } = wizardStateFromDraft(next))
        revision = next.revision
        errors = {}
        initialPayload = JSON.stringify(savePayload(next))
        savedStatus = 'Tersimpan'
      } finally {
        busy = false
        if (!handle.signal.aborted) handle.update()
      }
    },
  })
  const lineAction = lineActions({
    lines: () => lines, busy: () => busy, draftKey: () => initializedId, hasDraft: () => !!handle.props.draft,
    dialog: () => dialogEl, setExcluded: (index) => { excludedLine = index }, clearError, ask: askToRemove,
    update: () => handle.update(), queueTask: (task) => handle.queueTask(task), save: () => void saveDraft(),
  })

  async function persist(draft: SpjDraftSerializable, payload: ReturnType<typeof savePayload>) {
    const [invalid] = Object.entries(lineValueErrors(lines))
    if (invalid) {
      showLineError(...invalid)
      return false
    }
    const sent = structuredClone(payload)
    const result = await saveWizardDraft(draft.id, sent, handle.signal)
    if (result.error) {
      const row = serverLineError(result.error)
      if (row) showLineError(row.id, row.message)
      else notice = result.error
      return false
    }
    revision = result.revision ?? revision
    initialPayload = JSON.stringify({ ...sent, revision })
    return true
  }

  async function saveDraft() {
    const draft = handle.props.draft
    if (!draft || draft.confirmed || busy || uploading > 0) return
    if (saving) {
      await saving
      if (handle.props.draft?.id !== draft.id || notice) return
      return saveDraft()
    }
    const payload = savePayload(draft)
    if (JSON.stringify(payload) === initialPayload) return
    notice = null
    savedStatus = ''
    saving = (async () => {
      try {
        if (await persist(draft, payload)) savedStatus = 'Tersimpan'
      } catch {
        if (!handle.signal.aborted) notice = 'Draft gagal disimpan. Periksa koneksi lalu coba lagi.'
      } finally {
        saving = null
        if (!handle.signal.aborted) handle.update()
      }
    })()
    await saving
  }

  async function generate() {
    if (saving) await saving
    const gate = generateGate(details, lines, groups, roles)
    ;({ missing, errors } = gate)
    if (missing.length) {
      for (const owner of gate.steps) flagged.add(owner)
      notice = null
      handle.update()
      handle.queueTask(() => showMissingList(dialogEl))
      return
    }
    let draft = handle.props.draft
    if (!draft || busy) return
    busy = true
    notice = null
    handle.update()
    try {
      let payload = savePayload(draft)
      if (JSON.stringify(payload) !== initialPayload && !await persist(draft, payload)) return
      const result = await generateWizardOutput(draft.id, payload, handle.signal)
      if (!result.message) {
        notice = result.error
        return
      }
      handle.props.onGenerated(result.message)
      close()
    } catch {
      if (!handle.signal.aborted) notice = 'Draft gagal dibuat. Periksa koneksi lalu coba lagi.'
    } finally {
      busy = false
      if (!handle.signal.aborted) handle.update()
    }
  }

  if (typeof window !== 'undefined') {
    let keydown = wizardKeydown({ open: () => !!handle.props.draft, confirming: () => !!confirmation,
      confirmingClose: () => confirmingClose, cancelClose, requestClose: () => requestClose(), dialog: () => dialogEl })
    window.addEventListener('keydown', keydown)
    handle.signal.addEventListener('abort', () => {
      window.removeEventListener('keydown', keydown)
      cancelWizardMotion(overlayEl)
      releaseScroll()
    })
  }

  return () => {
    let draft = handle.props.draft
    if (!draft) {
      initializedId = ''
      return <div data-spj-overlay="" mix={spjDraftOverlayStyle}><section mix={spjDraftDialogStyle} /></div>
    }
    if (draft.id !== initializedId) {
      syncDraft(draft)
      handle.queueTask(() => {
        if (handle.props.draft && overlayEl && dialogEl) releaseScroll = activateWizard(overlayEl, dialogEl)
      })
    }
    let currency = draft.fields.currency || 'IDR'
    let total = computeLocalTotal(lines, true, selected)
    let locked = draft.confirmed

    return (
      <div data-spj-overlay="" data-open={confirmingClose || initializedId ? 'true' : undefined} mix={[spjDraftOverlayStyle, ref((node) => { overlayEl = node as HTMLElement }),
        on<HTMLDivElement, 'click'>('click', (event) => { if (event.target === overlayEl) requestClose() })]}>
        <section role="dialog" aria-modal="true" aria-labelledby={confirmingClose ? 'spj-discard-title' : 'spj-stepper-title'} tabIndex={-1}
          data-lenis-prevent="" mix={[spjDraftDialogStyle, ref((node) => { dialogEl = node as HTMLElement })]}>
          {confirmingClose ? <>
            <div mix={spjDraftBodyStyle}><h2 id="spj-discard-title">Tutup tanpa menyimpan?</h2></div>
            <footer mix={spjDraftFooterStyle}>
              <Button variant="outline" mix={ref((node) => { cancelButton = node as HTMLButtonElement })} onClick={cancelClose}>Batal</Button>
              <Button variant="danger" onClick={close}>Tutup</Button>
            </footer>
          </> : <>
          <header mix={spjDraftHeaderStyle}>
            <div><h2 id="spj-stepper-title">Buat draft SPJ</h2>
              <a className="min-h-11" href={routes.spj.review.href({ draftId: draft.id })} mix={on('click', (event) => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                event.preventDefault()
                requestClose(routes.spj.review.href({ draftId: draft.id }))
              })}>Buka halaman penuh</a>
            </div>
            <IconButton aria-label="Tutup dialog" icon={<Icon name="X" size={20} />} variant="ghost" size="lg" disabled={busy || uploading > 0} onClick={() => requestClose()} />
          </header>
          {spjWizardNav(step, busy || uploading > 0,
            [...flagged].filter((owner) => Object.keys(wizardErrors(owner, details, lines, groups, roles)).length), go)}
          <div data-spj-body="" data-wizard-motion="" data-lenis-prevent="" data-readonly={locked ? '' : undefined} mix={[spjDraftBodyStyle,
            on('focusout', (event) => {
              if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) void saveDraft()
            })]}>
            {locked ? spjConfirmedBanner(<Button size="lg" variant="outline" onClick={showOutputs}>Lihat hasil</Button>) : null}
            {/* A disabled fieldset natively disables every control inside; step navigation and the review's
                "Ubah" jumps (step 4 holds no edits) stay outside it. */}
            <fieldset disabled={locked} aria-disabled={locked ? 'true' : undefined} className="contents [&_:disabled]:pointer-events-none">
            {step === 1 ? wizardContext({ details, suggestedSlots, errors, invalidProps,
              editActivity: (key, value) => {
                details[0] = { ...details[0], [key]: value }
                clearError(`spj-activity-${key}`)
                if (key === 'program') groups = groups.map((group) => ({ ...group, program: value }))
                handle.update()
              },
            }) : null}
            {step === 2 ? wizardStores({ details, groups, suggestedSlots, errors, invalidProps, lines, selected, currency, busy, lineProposals,
              edit: (index, patch) => {
                for (const key of ['qty', 'unit_price'] as const) if (key in patch) clearError(lineInputId(index, key))
                lineAction.edit(index, patch)
              },
              remove: lineAction.remove, restore: lineAction.restore, add: lineAction.add,
              move: storeAction.move, removeStore: storeAction.remove, addStore: storeAction.add, reextract: storeAction.reextract,
              editHeader: (index, key, value) => {
                if (key !== 'vendor') details[index] = { ...details[index], [key]: value }
                if (key === 'vendor' || key === 'date') groups = groups.map((group, position) =>
                  position === index || group.spby_index === index ? { ...group, [key]: value } : group)
                clearError(`spj-shop-${index}-${key}`)
                handle.update()
                if (key === 'date') void saveDraft()
              },
            }) : null}
            {step === 3 ? spjWizardPhotos({
              groups, evidence, notes, uploading: uploading > 0, canUpload: uploading < COMPOSER_UPLOAD_CONCURRENCY,
              errors, invalidProps, storeCount: details.length,
              add: photos.add, remove: photos.remove,
              uploadPhoto, update: () => handle.update(),
            }) : null}
            </fieldset>
            {step === 4 ? spjWizardReview({
              details, groups, lines, evidence, selected, notes, currency,
              missing: missing.filter(({ id }) => errors[id]),
              edit: (target, id) => { go(target); handle.queueTask(() => {
                let field = document.getElementById(id)
                field?.scrollIntoView?.({ block: 'center' })
                field?.focus() // a disabled field on a confirmed draft cannot take focus; scrolling still lands on it
              }) },
            }) : null}
          </div>
          {excludedLine !== null ? <div className="pointer-events-none fixed inset-x-4 bottom-24 z-50 flex justify-center [&>*]:pointer-events-auto">
            <ToastStack items={[{ id: 'spj-excluded-line', title: 'Barang dikecualikan.', action: {
              label: 'Urungkan', run: () => lineAction.restore(excludedLine!),
            } }]} onDismiss={() => { excludedLine = null; handle.update() }} />
          </div> : null}
          {notice ? <div className="px-oai-12 pb-oai-6"><Alert tone="error" title={notice} /></div> : null}
          {wizardFooter({ step, busy: busy || uploading > 0, total: formatCurrency(total, currency),
            savedStatus, hint, previous, next, generate, saveDraft, locked, close: () => requestClose() })}
          {confirmation ? <ConfirmDialog {...confirmation} dismiss={() => { confirmation = null; handle.update() }} /> : null}
          </>}
        </section>
      </div>
    )
  }
}
