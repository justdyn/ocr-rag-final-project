/**
 * Library data-table footer — rows-per-page + page buttons (render helper).
 */
import { on } from 'remix/component'

import { Icon } from '../icons.tsx'
import { Button, IconButton } from '../primitives/button.tsx'
import { fieldStyle } from '../primitives/form-controls.tsx'

import { SHELL_COPY } from '../../utils/chat-shell-copy.ts'
import { pageRange, showingRange, totalPages } from '../../utils/library-pagination.ts'

export const LIBRARY_PAGE_SIZE_OPTIONS = [10, 20, 30, 50] as const

export type LibraryTableFooterProps = {
  page: number
  limit: number
  total: number
  disabled?: boolean
  onLimitChange: (limit: number) => void
  onPageChange: (page: number) => void
}

export function renderLibraryTableFooter(props: LibraryTableFooterProps) {
  let pages = totalPages(props.total, props.limit)
  let range = showingRange(props.page, props.limit, props.total)
  let tokens = pageRange(props.page, pages)
  let atStart = props.page <= 1
  let atEnd = props.page >= pages

  return (
    <div data-library-footer="" className="flex flex-wrap items-center justify-between gap-oai-6 border-t border-oai-border bg-oai-bg-primary px-oai-6 py-oai-4 text-oai-web-body-sm text-oai-text-secondary">
      <p className="m-0 whitespace-nowrap">
        {props.total === 0 ? 'Showing 0 of 0' : `Showing ${range.start}-${range.end} of ${props.total}`}
      </p>
      <div className="ms-auto flex flex-wrap items-center gap-oai-6">
        <label className="relative inline-flex items-center gap-oai-4">
          <span>{SHELL_COPY.libraryRowsPerPage}</span>
          <select
            aria-label={SHELL_COPY.libraryRowsPerPage}
            value={String(props.limit)}
            disabled={props.disabled}
            className={`${fieldStyle} !min-h-9 !w-auto appearance-none !py-0 !pe-oai-12 !text-oai-web-body-sm`}
            mix={on('change', (event) => {
              let next = Number((event.currentTarget as HTMLSelectElement).value)
              if (Number.isFinite(next)) props.onLimitChange(next)
            })}
          >
            {LIBRARY_PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={String(size)}>{size}</option>
            ))}
          </select>
          <span className="pointer-events-none absolute end-oai-4 grid"><Icon name="ChevronDown" size={12} /></span>
        </label>
        <div role="navigation" aria-label="Pagination" className="inline-flex max-w-full flex-wrap items-center justify-end gap-oai-2">
          <Button variant="ghost" disabled={props.disabled || atStart} iconLeft={<Icon name="ChevronLeft" size={10} />}
            onClick={() => props.onPageChange(props.page - 1)}><span data-library-page-label="" className="max-sm:sr-only">{SHELL_COPY.libraryPrev}</span></Button>
          {tokens.map((token, index) =>
            token === 'ellipsis' ? (
              <span key={`e-${index}`} aria-hidden="true" className="px-oai-2">…</span>
            ) : (
              <IconButton key={token} variant={token === props.page ? 'secondary' : 'ghost'} disabled={props.disabled}
                aria-label={`Page ${token}`} aria-current={token === props.page ? 'page' : undefined}
                icon={token} onClick={() => props.onPageChange(token)} />
            ),
          )}
          <Button variant="ghost" disabled={props.disabled || atEnd} iconRight={<Icon name="ChevronRight" size={10} />}
            onClick={() => props.onPageChange(props.page + 1)}><span data-library-page-label="" className="max-sm:sr-only">{SHELL_COPY.libraryNext}</span></Button>
        </div>
      </div>
    </div>
  )
}
