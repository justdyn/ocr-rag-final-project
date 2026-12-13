import { on, ref, type Handle } from 'remix/component'
import { Icon } from '../icons.tsx'

type SearchFieldProps = {
  value: string
  onInput: (value: string) => void
  onClear?: () => void
  onEnter?: () => void
  label: string
  placeholder?: string
  id?: string
  name?: string
  disabled?: boolean
  className?: string
  borderless?: boolean
  clearLabel?: string
}

export function SearchField(handle: Handle<SearchFieldProps>) {
  let input: HTMLInputElement | null = null
  return () => {
    let { value, onInput, onClear, onEnter, label, placeholder, id, name, disabled, className, borderless, clearLabel } = handle.props
    function clear() {
      input?.focus()
      if (onClear) onClear()
      else onInput('')
    }
    return <div data-search-field="" className={`relative h-9 min-w-0 ${className ?? ''}`}>
      <span data-search-field-icon="" className="pointer-events-none absolute inset-y-0 start-[12.8px] grid place-items-center text-oai-icon-tertiary">
        <Icon name="Search" size={20} />
      </span>
      <input id={id} name={name} type="search" aria-label={label} placeholder={placeholder} value={value} disabled={disabled}
        className={`h-full w-full min-w-0 appearance-none rounded-oai-full ${borderless ? "border-0 bg-transparent" : "border border-oai-border bg-oai-bg-primary"} ps-[39.8px] text-sm leading-5 text-oai-text-primary placeholder:text-oai-text-tertiary disabled:opacity-50 [&::-webkit-search-cancel-button]:appearance-none ${onClear ? 'pe-10' : 'pe-3'}`}
        mix={[ref(node => { input = node }), on('input', event => onInput(event.currentTarget.value)),
          on('keydown', event => {
            if (event.isComposing) return
            if (event.key === 'Enter') {
              event.preventDefault()
              onEnter?.()
            }
            if (event.key === 'Escape' && event.currentTarget.value) {
              event.preventDefault()
              event.stopPropagation()
              clear()
            }
          })]} />
      {onClear && value && <button type="button" aria-label={clearLabel ?? "Clear search"} disabled={disabled}
        className="absolute inset-y-0 end-3 my-auto grid size-5 place-items-center rounded-oai-full text-oai-icon-tertiary hover:bg-oai-bg-tertiary"
        mix={on('click', clear)}><Icon name="X" size={14} /></button>}
    </div>
  }
}
