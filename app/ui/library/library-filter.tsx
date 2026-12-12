import { on, type Handle } from 'remix/component'

import { focusOutline } from '../primitives/button.tsx'
import { SHELL_COPY } from '../../utils/chat-shell-copy.ts'
import type { LibraryFileType } from '../../utils/file-types.ts'

type Props = {
  value: LibraryFileType
  onChange: (value: LibraryFileType) => void
}

const FILTERS: readonly [LibraryFileType, string][] = [
  ['all', SHELL_COPY.libraryTabAll],
  ['images', SHELL_COPY.libraryTabImages],
  ['documents', SHELL_COPY.libraryTabDocuments],
]

export function LibraryFilter(handle: Handle<Props>) {
  return () => {
    let selectedIndex = FILTERS.findIndex(([value]) => value === handle.props.value)

    function keydown(event: KeyboardEvent, index: number) {
      let direction = getComputedStyle(event.currentTarget as Element).direction === 'rtl' ? -1 : 1
      let next = event.key === 'Home' ? 0 : event.key === 'End' ? FILTERS.length - 1
        : event.key === 'ArrowRight' ? (index + direction + FILTERS.length) % FILTERS.length
        : event.key === 'ArrowLeft' ? (index - direction + FILTERS.length) % FILTERS.length : -1
      if (next < 0) return
      event.preventDefault()
      let [value] = FILTERS[next]
      handle.props.onChange(value)
      ;(event.currentTarget as HTMLButtonElement).ownerDocument.querySelector<HTMLButtonElement>(`[data-library-filter="${value}"]`)?.focus()
    }

    return <div className="library-filter relative inline-flex h-[38px] w-[230px] items-center rounded-oai-full bg-oai-bg-secondary p-[4px]"
      role="radiogroup" aria-label="Library filters" data-filter-index={selectedIndex}>
      <span aria-hidden="true" className="library-filter-indicator absolute start-[4px] top-[4px] h-[30px] w-[74px] rounded-oai-full bg-white" />
      {FILTERS.map(([value, label], index) => <button key={value} data-library-filter={value} type="button" role="radio"
        aria-checked={handle.props.value === value} tabIndex={handle.props.value === value ? 0 : -1}
        className={`relative z-10 inline-flex h-[30px] w-[74px] shrink-0 items-center justify-center rounded-oai-full px-0 text-[13px] leading-[18px] font-[510] tracking-[-0.08px] text-[#0d0d0d] hover:text-[#0d0d0d] ${focusOutline}`}
        mix={[on('click', () => handle.props.onChange(value)), on('keydown', event => keydown(event, index))]}>
        {label}
      </button>)}
    </div>
  }
}
