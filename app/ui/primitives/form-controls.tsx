import { on, ref, type Handle, type MixInput, type RemixNode } from 'remix/component'
import { focusOutline, focusRing } from './button.tsx'

type CommonControl = {
  id: string
  name?: string
  disabled?: boolean
  required?: boolean
  'aria-label'?: string
  'aria-invalid'?: true
  'aria-describedby'?: string
}

type TextControl = CommonControl & { defaultValue?: string; value?: string | number; placeholder?: string; minLength?: number; maxLength?: number; className?: string }
export const fieldStyle = `block min-h-11 w-full min-w-0 rounded-oai-md border border-oai-border bg-oai-bg-primary px-oai-6 py-oai-4 text-oai-web-body text-oai-text-primary placeholder:text-oai-text-secondary hover:border-oai-border-heavy focus:border-oai-border disabled:opacity-50 ${focusOutline}`

export function TextInput(handle: Handle<TextControl & {
  type?: 'text' | 'email' | 'password' | 'search' | 'date' | 'number'; autoComplete?: string; min?: string; step?: string; inputMode?: 'numeric'
  mix?: MixInput<HTMLInputElement>
}>) {
  return () => {
    let { type, ...props } = handle.props
    let styled = { ...props, className: `${fieldStyle} ${props.className ?? ''}` }
    if (type === 'email') return <input type="email" {...styled} />
    if (type === 'password') return <input type="password" {...styled} />
    if (type === 'number') return <input type="number" {...styled} />
    if (type === 'date') return <input type="date" {...styled} />
    if (type === 'search') return <input type="search" {...styled} />
    return <input type="text" {...styled} />
  }
}

const fitTextarea = (field: HTMLTextAreaElement) => {
  field.style.height = 'auto'
  field.style.height = `${field.scrollHeight + field.offsetHeight - field.clientHeight}px`
}

export function Textarea(handle: Handle<TextControl & { rows?: number; autoGrow?: boolean; mix?: MixInput<HTMLTextAreaElement> }>) {
  return () => {
    let { autoGrow, defaultValue, mix, ...props } = handle.props
    return <textarea {...props} defaultValue={defaultValue} className={fieldStyle}
      mix={[mix, autoGrow ? [ref((field) => fitTextarea(field)), on('input', (event) => fitTextarea(event.currentTarget))] : undefined]} />
  }
}

type Option = { value: string; label: string; disabled?: boolean }
export function Select(handle: Handle<CommonControl & { options: readonly Option[]; defaultValue?: string; mix?: MixInput<HTMLSelectElement> }>) {
  return () => {
    let { options, defaultValue, mix, ...props } = handle.props
    return <select {...props} className={fieldStyle} mix={mix}>
      {options.map(option => <option key={option.value} value={option.value} disabled={option.disabled}
        selected={option.value === defaultValue}>{option.label}</option>)}
    </select>
  }
}

type Choice = CommonControl & { label: string; defaultChecked?: boolean; value?: string; onChange?: (checked: boolean) => void }
const choiceStyle = `min-h-oai-16 inline-flex items-center gap-oai-4 text-oai-web-body-sm has-disabled:opacity-50`
const inputStyle = `size-oai-8 accent-oai-icon-blue ${focusRing}`

function renderChoice(props: Choice, type: 'checkbox' | 'radio', toggle = false) {
  let { label, onChange, ...inputProps } = props
  let mix = onChange ? on<HTMLInputElement, 'change'>('change', event => onChange(event.currentTarget.checked)) : undefined
  return <label className={choiceStyle}>
    {type === 'radio' ? <input {...inputProps} type="radio" className={inputStyle} mix={mix} />
    : <input {...inputProps} type="checkbox" role={toggle ? 'switch' : undefined}
      className={toggle
        ? `h-oai-12 w-oai-20 appearance-none rounded-oai-full border border-oai-control-border bg-oai-bg-secondary p-0.5 before:block before:size-oai-8 before:rounded-oai-full before:bg-oai-text-primary before:content-[''] checked:bg-oai-bg-tertiary checked:before:translate-x-full rtl:checked:before:-translate-x-full ${focusRing}`
        : inputStyle} mix={mix} />}
    {label}
  </label>
}

export function Checkbox(handle: Handle<Choice>) {
  return () => renderChoice(handle.props, 'checkbox')
}

export function Radio(handle: Handle<Choice & { name: string }>) {
  return () => renderChoice(handle.props, 'radio')
}

export function RadioGroup(handle: Handle<{ label: string; children: RemixNode; disabled?: boolean }>) {
  return () => <fieldset disabled={handle.props.disabled} className="grid gap-oai-1">
    <legend className="text-oai-web-body-sm font-semibold">{handle.props.label}</legend>
    {handle.props.children}
  </fieldset>
}

export function Switch(handle: Handle<Choice>) {
  return () => renderChoice(handle.props, 'checkbox', true)
}
