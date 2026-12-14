import { Alert } from './primitives/alert.tsx'
/**
 * Chat composer: draft, multi-file attach, implicit KB bind (extracted to stay under 500 lines, §2.2).
 * Regular component (not clientEntry) — lives inside ChatShellMainPanel's hydrated tree.
 */
import { on, ref, type Handle } from 'remix/component'
import { routes } from '../routes.ts'
import { COMPOSER_UPLOAD_CONCURRENCY, mapPool } from '../utils/async-pool.ts'
import { SHELL_COPY } from '../utils/chat-shell-copy.ts'
import { newChatLocalId } from '../utils/chat-stream-client.ts'
import {
  asAttachmentStatus,
  attachmentKind,
  isActiveAttachmentStatus,
  isImageAttachment,
  isUnpersistedUpload,
  previewStateForRow,
  previewUrlForFile,
  revokePreviewUrl,
  canSendTurn,
  sentAttachmentsFrom,
  type AttachmentPreview,
  type AttachmentPreviewState,
  type ComposerAttachment,
  type SentAttachment,
} from '../utils/composer-attachments.ts'
import {
  postAddKnowledgeFileJson,
  postCreateKnowledgeJson,
} from '../utils/composer-knowledge-client.ts'
import { ACCEPTED_UPLOAD_ACCEPT, formatFileError, validateClientUpload } from '../utils/file-errors.ts'
import {
  deleteLibraryFile,
  FILE_STATUS_POLL_BACKOFF,
  FILE_STATUS_POLL_MIN_MS,
  FILE_STATUS_POLL_MS,
  fetchFileStatus,
  postLibraryUpload,
} from '../utils/file-upload-client.ts'
import { bindFilesToChatKnowledge } from '../utils/implicit-knowledge.ts'
import { createProgressThrottle, overallAttachmentProgress } from '../utils/upload-progress.ts'
import { compressImageForUpload } from '../utils/image-compress.ts'
import { ComposerInput } from './chat-shell/composer-input.tsx'
import { ComposerAttachmentPreview } from './chat-shell/composer-attachment-preview.tsx'
import { ComposerAttachmentStrip } from './chat-shell/composer-attachment-strip.tsx'
import type { SpjDraftSerializable } from './spj-review-panel.tsx'
import {
  composerSectionStyle,
} from './styles/chat-shell/composer-styles.ts'
export type ChatShellComposerProps = {
  authenticated: boolean
  knowledgeId: string | null
  conversationId?: string | null
  knowledgeName: string | null
  streaming: boolean
  resetGeneration: number
  onSend: (query: string, sent: SentAttachment[]) => void
  onScopeReady: (knowledgeId: string, knowledgeName: string) => void
  onSpjDraftOpen: (draft: SpjDraftSerializable, opener: HTMLButtonElement) => void
}
export function ChatShellComposer(handle: Handle<ChatShellComposerProps>) {
  let draft = ''
  let fileInputEl: HTMLInputElement | null = null
  let attachments: ComposerAttachment[] = []
  let progressById = new Map<string, number>()
  let serverProgressById = new Map<string, number>()
  let abortUploadByLocalId = new Map<string, () => void>()
  let stripTick: (() => void) | null = null
  let addedFileIds = new Set<string>()
  // Click-to-preview: which row is open, its (possibly lazy) blob URL, and who opened it.
  let previewState: AttachmentPreviewState | null = null
  let previewOpener: HTMLElement | null = null
  let sessionKnowledgeId: string | null = handle.props.knowledgeId
  let sessionKnowledgeName: string | null = handle.props.knowledgeName
  let uploadNotice: { tone: 'error'; text: string } | null = null
  let spjDraftNotice: { tone: 'error'; text: string } | null = null
  let spjDraftLoading = false
  let binding: Promise<void> | undefined
  let uploadBatch = Promise.resolve()
  let sending = false
  let pollTimer: ReturnType<typeof setTimeout> | null = null
  let pollDelay = FILE_STATUS_POLL_MIN_MS
  let lastReset = handle.props.resetGeneration
  // lastReset compared in render so New chat (resetGeneration++) clears attach state without remount.
  function bindStripTick(tick: (() => void) | null) {
    stripTick = tick
  }
  function progressOf(localId: string): number | null {
    let row = attachments.find((item) => item.localId === localId)
    if (!row) return null
    return overallAttachmentProgress(
      row.status,
      progressById.get(localId) ?? null,
      serverProgressById.get(localId) ?? null,
    )
  }
  function revokeAllPreviews() {
    for (let row of attachments) revokePreviewUrl(row.previewUrl)
  }
  function abortAllUploads() {
    for (let abort of abortUploadByLocalId.values()) abort()
    abortUploadByLocalId = new Map()
  }
  function dropLocalRow(localId: string) {
    let row = attachments.find((item) => item.localId === localId)
    if (row) revokePreviewUrl(row.previewUrl)
    attachments = attachments.filter((item) => item.localId !== localId)
    progressById.delete(localId)
    serverProgressById.delete(localId)
    abortUploadByLocalId.delete(localId)
  }
  /** Unmount the unsent strip after send — do not DELETE; files stay on the chat KB. */
  function releaseDraftStrip() {
    closePreview()
    revokeAllPreviews()
    attachments = []
    progressById = new Map()
    uploadNotice = null
  }
  function openPreview(localId: string) {
    let row = attachments.find((item) => item.localId === localId)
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
  function removeDraftAttachment(localId: string) {
    if (previewState?.localId === localId) closePreview()
    let row = attachments.find((item) => item.localId === localId)
    if (!row) return
    abortUploadByLocalId.get(localId)?.()
    abortUploadByLocalId.delete(localId)
    let fileId = row.fileId
    let abortOnly = isUnpersistedUpload(row)
    dropLocalRow(localId)
    handle.update()
    if (abortOnly || !fileId) return
    addedFileIds.delete(fileId)
    void deleteLibraryFile(fileId)
  }
  function stopPoll() {
    if (pollTimer) {
      clearTimeout(pollTimer)
      pollTimer = null
    }
    pollDelay = FILE_STATUS_POLL_MIN_MS
  }
  handle.signal.addEventListener('abort', () => {
    stopPoll()
    abortAllUploads()
    closePreview()
    revokeAllPreviews()
  })
  function patchAttachment(localId: string, patch: Partial<ComposerAttachment>) {
    attachments = attachments.map((row) =>
      row.localId === localId ? { ...row, ...patch } : row,
    )
  }
  function startPoll() {
    if (pollTimer) return
    if (!attachments.some((row) => isActiveAttachmentStatus(row.status) && row.fileId)) {
      return
    }
    scheduleNextPoll()
  }
  function scheduleNextPoll() {
    let timer = pollTimer = setTimeout(async () => {
      await pollActive(timer)
      if (pollTimer !== timer) return
      pollDelay = Math.min(FILE_STATUS_POLL_MS, pollDelay * FILE_STATUS_POLL_BACKOFF)
      scheduleNextPoll()
    }, pollDelay)
  }
  async function pollActive(timer: ReturnType<typeof setTimeout>) {
    let active = attachments.filter((row) => isActiveAttachmentStatus(row.status) && row.fileId)
    if (active.length === 0) {
      stopPoll()
      await maybeBindKnowledge()
      return
    }
    await Promise.all(
      active.map(async (row) => {
        let status = await fetchFileStatus(row.fileId!)
        if (!status || pollTimer !== timer || !attachments.some((item) => item.localId === row.localId)) return
        if (typeof status.progress === 'number') {
          serverProgressById.set(row.localId, status.progress)
        }
        patchAttachment(row.localId, {
          status: asAttachmentStatus(status.status),
          error: status.status === 'failed' ? formatFileError(status.error) : null,
        })
      }),
    )
    if (pollTimer !== timer) return
    handle.update()
    if (!attachments.some((row) => isActiveAttachmentStatus(row.status))) {
      stopPoll()
      await maybeBindKnowledge()
    }
  }
  async function maybeBindKnowledge() {
    if (binding) return binding
    if (attachments.some((row) => !row.fileId && row.status !== 'failed')) return
    let readyIds = sentAttachmentsFrom(attachments).map((row) => row.fileId).filter((id) => !addedFileIds.has(id))
    if (readyIds.length === 0) return
    let generation = lastReset
    binding = (async () => {
      let readyNames = attachments
        .filter((row) => row.fileId && row.status !== 'failed')
        .map((row) => row.filename)
      let result = await bindFilesToChatKnowledge({
        knowledgeId: sessionKnowledgeId ?? handle.props.knowledgeId,
        knowledgeName: sessionKnowledgeName ?? handle.props.knowledgeName,
        filenames: readyNames,
        fileIds: readyIds,
        createKnowledge: async (body) => postCreateKnowledgeJson(body),
        addFile: postAddKnowledgeFileJson,
      })
      if (generation !== lastReset || handle.signal.aborted) return
      if (!result.ok) {
        uploadNotice = { tone: 'error', text: result.error }
        handle.update()
        return
      }
      for (let id of readyIds) addedFileIds.add(id)
      sessionKnowledgeId = result.id
      sessionKnowledgeName = result.name
      handle.props.onScopeReady(result.id, result.name)
      handle.update()
    })()
    let current = binding
    try { await current } finally { if (binding === current) binding = undefined }
  }

  async function handleSpjDraft(opener: HTMLButtonElement) {
    if (!handle.props.authenticated) {
      window.location.href = routes.login.index.href()
      return
    }
    let { conversationId } = handle.props
    if (!conversationId) return
    if (spjDraftLoading) return

    spjDraftLoading = true
    spjDraftNotice = null
    handle.update()

    try {
      let res = await fetch(routes.spj.open.href({ conversationId }), {
        method: 'POST',
        credentials: 'same-origin',
      })
      if (!res.ok) {
        let errorJson = await res.json().catch(() => ({}))
        spjDraftNotice = {
          tone: 'error',
          text: (errorJson as { error?: string }).error ?? 'Could not create SPJ draft.',
        }
        spjDraftLoading = false
        handle.update()
        return
      }
      let data = (await res.json()) as SpjDraftSerializable
      spjDraftLoading = false
      handle.update()
      if (handle.props.conversationId === conversationId) {
        handle.props.onSpjDraftOpen(data, opener)
      }
    } catch {
      spjDraftNotice = { tone: 'error', text: 'Could not create SPJ draft.' }
      spjDraftLoading = false
      handle.update()
    }
  }

  async function uploadQueued(file: File, localId: string) {
    let report = createProgressThrottle((fraction) => {
      progressById.set(localId, fraction)
      stripTick?.()
    })
    // Shrink large photos before they leave the browser (faster upload + OCR).
    let payload = await compressImageForUpload(file)
    if (handle.signal.aborted || !attachments.some((row) => row.localId === localId)) return
    let upload = postLibraryUpload(payload, report)
    abortUploadByLocalId.set(localId, () => upload.abort())
    let result = await upload.done
    abortUploadByLocalId.delete(localId)
    if (!attachments.some((row) => row.localId === localId)) {
      if (result.ok) void deleteLibraryFile(result.file.id)
      return
    }
    if (!result.ok) {
      if (result.aborted) return
      patchAttachment(localId, { status: 'failed', error: result.error })
      handle.update()
      return
    }
    patchAttachment(localId, {
      fileId: result.file.id,
      status: asAttachmentStatus(result.file.status),
      error: null,
    })
    handle.update()
    // Start polling this file now instead of waiting for the whole batch.
    startPoll()
  }

  async function handleComposerFiles(files: File[]) {
    if (!handle.props.authenticated) {
      window.location.href = routes.login.index.href()
      return
    }
    if (files.length === 0) return

    let queued: { file: File; localId: string }[] = []
    for (let file of files) {
      let localId = newChatLocalId('att')
      let rejection = validateClientUpload(file)
      attachments = [
        ...attachments,
        {
          localId,
          filename: file.name,
          fileId: null,
          status: rejection ? 'failed' : 'uploading',
          error: rejection,
          previewUrl: rejection ? null : previewUrlForFile(file),
          image: isImageAttachment(file),
          file,
        },
      ]
      if (!rejection) queued.push({ file, localId })
    }
    // Mount strip before XHR ticks so progress hits stripTick, not this textarea.
    await handle.update()

    // Cap in-flight POSTs; each row still tracks uploading/pending/processing/ready/failed.
    await mapPool(queued, COMPOSER_UPLOAD_CONCURRENCY, ({ file, localId }) =>
      uploadQueued(file, localId),
    )
    handle.update()
    startPoll()
    await maybeBindKnowledge()
  }


  function resetComposer() {
    stopPoll()
    abortAllUploads()
    closePreview()
    revokeAllPreviews()
    draft = ''
    attachments = []
    progressById = new Map()
    addedFileIds = new Set()
    sessionKnowledgeId = handle.props.knowledgeId
    sessionKnowledgeName = handle.props.knowledgeName
    uploadNotice = null
    spjDraftNotice = null
    spjDraftLoading = false
    binding = undefined
    uploadBatch = Promise.resolve()
    sending = false
  }

  return () => {
    if (handle.props.resetGeneration !== lastReset) {
      lastReset = handle.props.resetGeneration
      resetComposer()
    }
    if (handle.props.knowledgeId && !sessionKnowledgeId) {
      sessionKnowledgeId = handle.props.knowledgeId
      sessionKnowledgeName = handle.props.knowledgeName
    }

    let uploading = attachments.some((row) => row.status === 'uploading')
    let attachPending = attachments.some((row) => isActiveAttachmentStatus(row.status))

    // Preview view derives from the live row so status changes reflect while open.
    let ps = previewState
    let previewRow = ps ? attachments.find((item) => item.localId === ps.localId) : null
    let previewView: AttachmentPreview | null =
      ps && previewRow
        ? {
            filename: previewRow.filename,
            kind: attachmentKind(previewRow),
            url: ps.url,
            status: previewRow.status,
            error: previewRow.error,
          }
        : null

    return (
      <section mix={composerSectionStyle} aria-label="Message composer">
        <input
          type="file"
          className="sr-only"
          tabIndex={-1}
          multiple
          accept={ACCEPTED_UPLOAD_ACCEPT}
          mix={[
            ref((node) => {
              fileInputEl = node as HTMLInputElement
            }),
            on('change', (event) => {
              let input = event.currentTarget
              let files = input.files ? Array.from(input.files) : []
              input.value = ''
              if (files.length > 0 && !sending) uploadBatch = handleComposerFiles(files)
            }),
          ]}
        />
        <ComposerInput
          draft={draft}
          streaming={handle.props.streaming}
          uploadPending={attachPending}
          uploading={uploading || sending}
          canSend={!sending && canSendTurn(draft, attachments)}
          onInput={(value) => {
            draft = value
            handle.update()
          }}
          onAttach={() => {
            if (!handle.props.authenticated) {
              window.location.href = routes.login.index.href()
              return
            }
            fileInputEl?.click()
          }}
          onSend={async () => {
            if (sending || handle.props.streaming || !canSendTurn(draft, attachments)) return
            let query = draft.trim() || 'Review the attached files.'
            let generation = lastReset
            let picked = attachments.map((row) => row.localId)
            sending = true
            handle.update()
            try {
              await uploadBatch
              await maybeBindKnowledge()
              if (generation !== lastReset || handle.signal.aborted) return
              if (picked.some((id) => !attachments.some((row) => row.localId === id))) return
              let sent = sentAttachmentsFrom(attachments)
              if (sent.length !== picked.length || sent.some((row) => !addedFileIds.has(row.fileId))) return
              if (draft.trim() === query) draft = ''
              stopPoll()
              releaseDraftStrip()
              handle.props.onSend(query, sent)
            } finally {
              if (generation === lastReset && !handle.signal.aborted) {
                sending = false
                handle.update()
              }
            }
          }}
          onSpjDraft={handle.props.authenticated && handle.props.conversationId && (sessionKnowledgeId ?? handle.props.knowledgeId)
            ? handleSpjDraft : undefined}
          spjDraftLoading={spjDraftLoading}
          attachments={attachments.length > 0 ? (
            <ComposerAttachmentStrip
              attachments={attachments}
              progressOf={progressOf}
              bindTick={bindStripTick}
              onRemove={removeDraftAttachment}
              onPreview={openPreview}
            />
          ) : null}
        />
        {uploadNotice ? (
          <Alert tone="error" title={uploadNotice.text} />
        ) : null}
        {spjDraftNotice ? (
          <Alert tone="error" title={spjDraftNotice.text} />
        ) : null}
        <ComposerAttachmentPreview preview={previewView} onClose={closePreview} />
      </section>
    )
  }
}
