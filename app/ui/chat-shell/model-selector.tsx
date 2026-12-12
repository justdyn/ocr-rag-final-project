/** Settings model picker with debounced search and paginated results. */
import { on, ref, type Handle } from 'remix/component'

import { routes } from '../../routes.ts'
import { SHELL_COPY } from '../../utils/chat-shell-copy.ts'
import { debounce } from '../../utils/debounce.ts'
import {
  modelDropdownStyle,
  modelListStyle,
  modelNameStyle,
  modelOptionStyle,
  modelSearchStyle,
  modelSelectorStyle,
  modelSelectorWrapStyle,
} from '../styles/chat-shell/main-styles.ts'
import { Icon } from '../icons.tsx'
import { Alert } from '../primitives/alert.tsx'

export type ModelOption = { id: string; name: string }

export type ChatModelSelectorProps = {
  labelledBy?: string
  selectedModelId: string | null
  selectedModelLabel: string
  onSelect: (model: ModelOption) => void
  onLoadError?: () => void
}

type ModelsApiPage = {
  items?: ModelOption[]
  next_offset?: number | null
  has_more?: boolean
  default_model?: string
}

export function ChatModelSelector(handle: Handle<ChatModelSelectorProps>) {
  let open = false
  let items: ModelOption[] = []
  let nextOffset: number | null = 0
  let hasMore = true
  let loading = false
  let loadError: string | null = null
  let listEl: HTMLElement | null = null
  let searchEl: HTMLInputElement | null = null
  let defaultModel: string | null = null
  let activeQuery = ''
  let request: AbortController | null = null
  let trigger: HTMLButtonElement | null = null

  let runSearch = debounce((q: string) => {
    request?.abort()
    loading = false
    activeQuery = q
    items = []
    nextOffset = 0
    hasMore = true
    loadError = null
    handle.update()
    void loadMore()
  }, 250)

  handle.signal.addEventListener('abort', () => {
    runSearch.cancel()
    request?.abort()
  })

  async function loadMore() {
    if (loading || !hasMore || handle.signal.aborted) return
    let controller = new AbortController()
    request = controller
    loading = true
    loadError = null
    handle.update()
    try {
      let params = new URLSearchParams()
      if (activeQuery.trim()) params.set('q', activeQuery.trim())
      params.set('offset', String(nextOffset ?? 0))
      params.set('limit', '40')
      let res = await fetch(`${routes.models.list.href()}?${params.toString()}`, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      })
      if (!res.ok) {
        let body = (await res.json().catch(() => null)) as { error?: string } | null
        throw new Error(body?.error || `Models request failed (${res.status})`)
      }
      let page = (await res.json()) as ModelsApiPage
      if (controller.signal.aborted) return
      if (typeof page.default_model === 'string' && page.default_model.trim()) {
        defaultModel = page.default_model.trim()
      }
      let batch = Array.isArray(page.items) ? page.items : []
      items = [...items, ...batch]
      hasMore = Boolean(page.has_more)
      nextOffset =
        typeof page.next_offset === 'number' ? page.next_offset : hasMore ? items.length : null
    } catch (error) {
      if (controller.signal.aborted) return
      handle.props.onLoadError?.()
      loadError =
        error instanceof Error ? error.message : 'Could not load models.'
      hasMore = false
    } finally {
      if (!controller.signal.aborted && !handle.signal.aborted) {
        loading = false
        handle.update()
      }
    }
  }

  // Prefetch after hydrate — sync loadMore/update in setup → scheduleUpdate not implemented.
  if (typeof window !== 'undefined') {
    handle.queueTask(() => {
      void loadMore()
    })
  }

  function setOpen(next: boolean) {
    if (open === next) return
    open = next
    handle.update()
  }

  function close() {
    setOpen(false)
    trigger?.focus()
  }

  function toggle() {
    let next = !open
    setOpen(next)
    if (next && items.length === 0) {
      activeQuery = searchEl?.value ?? ''
      void loadMore()
    }
    if (next) {
      handle.queueTask(() => searchEl?.focus())
    }
  }

  function selectModel(model: ModelOption) {
    handle.props.onSelect(model)
    close()
  }

  function onListScroll() {
    if (!listEl || loading || !hasMore) return
    let remaining = listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight
    if (remaining < 80) void loadMore()
  }

  return () => {
    let {
      labelledBy,
      selectedModelId,
      selectedModelLabel,
    } = handle.props
    let label =
      selectedModelLabel.trim() ||
      defaultModel ||
      SHELL_COPY.modelSearchPlaceholder

    return (
      <div mix={modelSelectorWrapStyle} data-open={open ? 'true' : 'false'}>
        <button
          type="button"
          aria-expanded={open ? 'true' : 'false'}
          aria-labelledby={labelledBy ? `${labelledBy} settings-llm-model-value` : undefined}
          aria-label={labelledBy ? undefined : `Selected model: ${label}`}
          mix={[
            modelSelectorStyle,
            ref((node) => { trigger = node as HTMLButtonElement | null }),
            on('click', () => {
              toggle()
            }),
          ]}
        >
          <span id={labelledBy ? "settings-llm-model-value" : undefined} mix={modelNameStyle}>{label}</span>
          <Icon name="ChevronDown" size={16} />
        </button>
        <div
          mix={[modelDropdownStyle, on('keydown', (event) => {
            if (event.key !== 'Escape') return
            event.stopPropagation()
            close()
          })]}
          data-open={open ? 'true' : 'false'}
          hidden={!open}
        >
          <input
            type="search"
            mix={[
              modelSearchStyle,
              ref((node) => {
                searchEl = node as HTMLInputElement | null
              }),
              on('input', (event) => {
                let value = (event.currentTarget as HTMLInputElement).value
                runSearch(value)
              }),

            ]}
            placeholder={SHELL_COPY.modelSearchPlaceholder}
            aria-label="Search models"
          />
          <div
            mix={[
              modelListStyle,
              ref((node) => {
                listEl = node as HTMLElement | null
              }),
              on('scroll', () => {
                onListScroll()
              }),
            ]}
            data-lenis-prevent=""
            role="group"
            aria-label="Available models"
          >
            {items.map((item) => {
              let selected = item.id === selectedModelId
              return (
                <button
                  type="button"
                  aria-pressed={selected}
                  data-selected={selected ? 'true' : 'false'}
                  data-model-id={item.id}
                  mix={[
                    modelOptionStyle,
                    on('click', () => {
                      selectModel(item)
                    }),
                  ]}
                >
                  <span>{item.name}</span>
                  <span data-id="">{item.id}</span>
                </button>
              )
            })}
            {loading ? <div data-status="">Loading…</div> : null}
            {loadError ? (
              <Alert tone="error" title={loadError} />
            ) : null}
            {!loading && !loadError && items.length === 0 ? (
              <div data-status="">No models found</div>
            ) : null}
          </div>
        </div>
      </div>
    )
  }
}
