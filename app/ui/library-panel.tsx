/**
 * Library main panel — server-paginated list/search/upload/delete/attach.
 */
import {
  clientEntry,
  navigate,
  on,
  ref,
  type Handle,
  type SerializableProps,
} from 'remix/component'

import { routes } from '../routes.ts'
import { SHELL_COPY } from '../utils/chat-shell-copy.ts'
import {
  postAddKnowledgeFileJson,
  postCreateKnowledgeJson,
} from '../utils/composer-knowledge-client.ts'
import { formatFileError, validateClientUpload } from '../utils/file-errors.ts'
import type { FileListPage, FileRecord, LibraryFileType } from '../utils/file-types.ts'
import { isActiveStatus } from '../utils/file-types.ts'
import { bindFilesToChatKnowledge } from '../utils/implicit-knowledge.ts'
import { stashPendingChatKnowledge } from '../utils/library-attach.ts'
import { formatLibraryActivity, libraryFileKind } from '../utils/library-files.ts'
import { totalPages } from '../utils/library-pagination.ts'
import {
  deleteLibraryFile,
  fetchFileStatus,
  fetchLibraryFiles,
  FILE_STATUS_POLL_MS,
  postLibraryUpload,
} from '../utils/file-upload-client.ts'
import { Icon } from './icons.tsx'
import { renderLibraryTableFooter } from './library/library-table-footer.tsx'
import { Alert } from './primitives/alert.tsx'
import { Button } from './primitives/button.tsx'
import { FileTypeTile, type FileArtifactKind } from './primitives/file-artifact-card.tsx'
import { SearchField } from './primitives/search-field.tsx'
import { Menu } from './primitives/menu.tsx'
import { LibraryFilter } from './library/library-filter.tsx'

export interface LibraryPanelProps extends SerializableProps {
  initialPage?: FileListPage
}

const SEARCH_DEBOUNCE_MS = 300
const DEFAULT_LIMIT = 10

function emptyCopy(tab: LibraryFileType): string {
  if (tab === 'images') return SHELL_COPY.libraryEmptyImages
  if (tab === 'documents') return SHELL_COPY.libraryEmptyDocuments
  return SHELL_COPY.libraryEmpty
}

export const LibraryPanel = clientEntry(
  import.meta.url,
  function LibraryPanel(handle: Handle<LibraryPanelProps>) {
    let seed = handle.props.initialPage
    let items: FileRecord[] = [...(seed?.items ?? [])]
    let total = seed?.total ?? 0
    let page = seed?.page ?? 1
    let limit = seed?.limit ?? DEFAULT_LIMIT
    let query = ''
    let tab: LibraryFileType = 'all'
    let loading = false
    let notice: string | null = null
    let uploading = false
    let fileInputEl: HTMLInputElement | null = null
    let pollTimer: ReturnType<typeof setInterval> | null = null
    let searchTimer: ReturnType<typeof setTimeout> | null = null
    let fetchSeq = 0

    handle.signal.addEventListener('abort', () => {
      if (pollTimer) clearInterval(pollTimer)
      if (searchTimer) clearTimeout(searchTimer)
    })

    function applyPage(next: FileListPage) {
      items = [...next.items]
      total = next.total
      page = next.page
      limit = next.limit
    }

    function upsertLocal(row: FileRecord) {
      let without = items.filter((f) => f.id !== row.id)
      items = [row, ...without].sort((a, b) => b.updated_at - a.updated_at)
    }

    async function reload(opts?: {
      page?: number
      limit?: number
      tab?: LibraryFileType
      query?: string
    }) {
      let nextPage = opts?.page ?? page
      let nextLimit = opts?.limit ?? limit
      let nextTab = opts?.tab ?? tab
      let nextQuery = opts?.query ?? query
      let seq = ++fetchSeq
      loading = true
      handle.update()
      let result = await fetchLibraryFiles({
        page: nextPage,
        limit: nextLimit,
        type: nextTab,
        q: nextQuery,
      })
      if (seq !== fetchSeq) return
      loading = false
      if (!result) {
        notice = 'Could not load library.'
        handle.update()
        return
      }
      // Clamp if delete emptied the current page.
      if (result.items.length === 0 && result.total > 0 && nextPage > 1) {
        page = totalPages(result.total, nextLimit)
        handle.update()
        await reload({ page, limit: nextLimit, tab: nextTab, query: nextQuery })
        return
      }
      applyPage(result)
      tab = nextTab
      query = nextQuery
      handle.update()
      if (items.some((f) => isActiveStatus(f.status))) startPoll()
      else stopPoll()
    }

    function stopPoll() {
      if (pollTimer) {
        clearInterval(pollTimer)
        pollTimer = null
      }
    }

    function startPoll() {
      stopPoll()
      pollTimer = setInterval(() => {
        void pollActive()
      }, FILE_STATUS_POLL_MS)
    }

    async function pollActive() {
      let active = items.filter((f) => isActiveStatus(f.status))
      if (active.length === 0) {
        stopPoll()
        return
      }
      await Promise.all(
        active.map(async (row) => {
          let status = await fetchFileStatus(row.id)
          if (!status) return
          upsertLocal({
            ...row,
            status: status.status,
            extraction_method: status.extraction_method,
            updated_at: Math.floor(Date.now() / 1000),
            meta:
              status.error != null
                ? { ...(row.meta ?? {}), error: status.error }
                : row.meta,
          })
        }),
      )
      handle.update()
      if (!items.some((f) => isActiveStatus(f.status))) stopPoll()
    }

    async function handleUploadFiles(list: FileList | null) {
      if (!list || list.length === 0) return
      uploading = true
      notice = null
      handle.update()
      let uploaded = false
      for (let file of Array.from(list)) {
        let rejection = validateClientUpload(file)
        if (rejection) {
          notice = rejection
          continue
        }
        let result = await postLibraryUpload(file).done
        if (!result.ok) {
          if (!result.aborted) notice = result.error
          continue
        }
        uploaded = true
      }
      uploading = false
      handle.update()
      if (uploaded) {
        // Newest-first: land on page 1 of current filters.
        await reload({ page: 1 })
      }
      if (fileInputEl) fileInputEl.value = ''
    }

    async function onDelete(fileId: string) {
      if (typeof window !== 'undefined' && !window.confirm(SHELL_COPY.libraryDeleteConfirm)) {
        return
      }
      let ok = (await deleteLibraryFile(fileId)).ok
      if (!ok) {
        notice = 'Could not delete file.'
        handle.update()
        return
      }
      await reload()
    }

    async function onAddToChat(file: FileRecord) {
      if (file.status !== 'ready') {
        notice = 'Wait until the file finishes processing.'
        handle.update()
        return
      }
      let result = await bindFilesToChatKnowledge({
        knowledgeId: null,
        filenames: [file.filename],
        fileIds: [file.id],
        createKnowledge: async (body) => postCreateKnowledgeJson(body),
        addFile: postAddKnowledgeFileJson,
      })
      if (!result.ok) {
        notice = result.error
        handle.update()
        return
      }
      stashPendingChatKnowledge(result.id, result.name)
      notice = SHELL_COPY.libraryAttachOk
      handle.update()
      void navigate(routes.home.href())
    }

    function contentHref(fileId: string): string {
      return routes.files.content.href({ fileId })
    }

    function statusNote(file: FileRecord): string | null {
      if (file.status === 'ready') return null
      if (file.status === 'failed') {
        let err =
          file.meta && typeof file.meta.error === 'string' ? file.meta.error : null
        return formatFileError(err) ?? 'Processing failed'
      }
      if (isActiveStatus(file.status)) return 'Processing…'
      return file.status
    }

    function setTab(next: LibraryFileType) {
      if (next === tab) return
      tab = next
      page = 1
      handle.update()
      void reload({ page: 1, tab: next })
    }

    function onSearchInput(value: string) {
      query = value
      handle.update()
      if (searchTimer) clearTimeout(searchTimer)
      searchTimer = setTimeout(() => {
        page = 1
        void reload({ page: 1, query: value })
      }, SEARCH_DEBOUNCE_MS)
    }

    if (items.some((f) => isActiveStatus(f.status))) startPoll()

    return () => {
      let showEmpty = !loading && items.length === 0
      return (
        <div className="grid w-full gap-oai-8 text-oai-text-primary" data-library-panel="">
          <div data-library-search-row="" className="flex h-9 min-w-0 items-center gap-3">
            <SearchField id="library-search" name="library-search" value={query}
              placeholder={SHELL_COPY.librarySearchPlaceholder} label={SHELL_COPY.librarySearchPlaceholder}
              className="max-w-90 flex-1" onInput={onSearchInput} />
            <button type="button" data-library-new="" disabled={uploading} mix={on('click', () => fileInputEl?.click())}
              className="inline-flex h-9 w-[73.5px] shrink-0 items-center gap-[6px] rounded-oai-full bg-oai-black-primary ps-[12.8px] pe-[12.8px] text-[14px] leading-[18px] font-medium text-white disabled:opacity-45">
              {SHELL_COPY.libraryNew}<Icon name="ChevronDown" size={16} />
            </button>
            <input
              type="file"
              multiple hidden
              mix={[
                ref((node) => {
                  fileInputEl = node as HTMLInputElement | null
                }),
                on('change', (event) => {
                  void handleUploadFiles((event.currentTarget as HTMLInputElement).files)
                }),
              ]}
            />
          </div>

          <LibraryFilter value={tab} onChange={setTab} />

          {notice ? <Alert tone={notice === SHELL_COPY.libraryAttachOk ? "success" : "error"} title={notice} /> : null}

          <div className="min-h-64">
          {showEmpty ? (
            <p className="p-oai-12 text-center text-oai-web-body-sm text-oai-text-secondary">{emptyCopy(tab)}</p>
          ) : (
            <div className="min-w-0 rounded-oai-lg border border-oai-border bg-oai-bg-primary transition-opacity duration-[var(--motion-fast)] ease-[var(--ease-out)] data-[loading=true]:opacity-60 motion-reduce:transition-none" role="table" aria-busy={loading ? 'true' : undefined} data-loading={loading ? 'true' : 'false'}>
              <div className="grid grid-cols-[minmax(0,1fr)_2.25rem] items-center gap-oai-6 rounded-t-oai-lg border-b border-oai-border bg-oai-bg-tertiary px-oai-6 py-oai-4 text-oai-web-label-sm text-oai-text-secondary md:grid-cols-[minmax(0,1fr)_10rem_2.25rem]" role="row">
                <span role="columnheader">{SHELL_COPY.libraryColName}</span>
                <span className="hidden md:block" role="columnheader">{SHELL_COPY.libraryColActivity}</span>
                <span role="columnheader" />
              </div>
              {loading && items.length === 0 ? (
                <p className="p-oai-12 text-center text-oai-web-body-sm text-oai-text-secondary">{SHELL_COPY.libraryLoading}</p>
              ) : (
                items.map((file) => {
                  let kind = libraryFileKind(file)
                  let extension = file.filename.split('.').at(-1)?.toLowerCase()
                  const artifactKind: FileArtifactKind | undefined =
                    extension === 'xlsx' ? 'xlsx' : kind === 'doc' ? 'docx' : kind === 'pdf' ? 'pdf' : undefined
                  let note = statusNote(file)
                  return (
                    <div
                      key={file.id}
                      data-library-row=""
                      role="row"
                      className="grid grid-cols-[minmax(0,1fr)_2.25rem] items-center gap-oai-6 border-b border-oai-border px-oai-6 py-oai-6 hover:bg-oai-bg-tertiary focus-within:bg-oai-bg-tertiary md:grid-cols-[minmax(0,1fr)_10rem_2.25rem]"
                    >
                      <div className="flex min-w-0 items-center gap-oai-6 [&>div]:min-w-0" role="cell">
                        {kind === 'image' ? <img src={contentHref(file.id)} alt="" loading="lazy"
                          className="size-oai-20 shrink-0 rounded-oai-md bg-oai-bg-tertiary object-cover" />
                        : artifactKind ? <FileTypeTile kind={artifactKind} />
                        : <span className="grid size-oai-20 shrink-0 place-items-center rounded-oai-md bg-oai-bg-tertiary">
                          <Icon name="FileDocument" size={20} />
                        </span>}
                        <div>
                          <p className="truncate text-oai-web-body-sm font-semibold">{file.filename}</p>
                          {note ? <p className="text-oai-web-caption text-oai-text-secondary">{note}</p> : null}
                        </div>
                      </div>
                      <p className="hidden text-oai-web-body-sm text-oai-text-secondary md:block" role="cell">
                        {formatLibraryActivity(file.updated_at)}
                      </p>
                      <div role="cell">
                        <Menu id={`library-file-${file.id}`} label={`File actions for ${file.filename}`}
                          triggerClassName="grid size-9 place-items-center rounded-oai-full hover:bg-oai-bg-secondary"
                          triggerContent={<Icon name="DotsHorizontal" size={16} />}
                          items={[
                            { label: SHELL_COPY.libraryPreview, href: contentHref(file.id), newTab: true },
                            { label: SHELL_COPY.libraryDownload, href: contentHref(file.id), download: file.filename },
                            { label: SHELL_COPY.libraryAddToChat, onSelect: () => { void onAddToChat(file) } },
                            { label: SHELL_COPY.libraryDelete, onSelect: () => { void onDelete(file.id) } },
                          ]} />
                      </div>
                    </div>
                  )
                })
              )}
              {renderLibraryTableFooter({
                page,
                limit,
                total,
                disabled: loading || uploading,
                onLimitChange: (nextLimit) => {
                  limit = nextLimit
                  page = 1
                  void reload({ page: 1, limit: nextLimit })
                },
                onPageChange: (nextPage) => {
                  page = nextPage
                  void reload({ page: nextPage })
                },
              })}
            </div>
          )}
          </div>
        </div>
      )
    }
  },
)
