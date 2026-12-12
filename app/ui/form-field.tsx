import { on, type Handle, type RemixNode } from 'remix/component'
import { TextInput } from './primitives/form-controls.tsx'
import { FormField as Field } from './primitives/form-field.tsx'

export type FormFieldProps = {
  id: string
  name: string
  label: string
  type?: 'text' | 'email' | 'password'
  autocomplete?: string
  required?: boolean
  defaultValue?: string
  error?: string
  hint?: RemixNode
  value?: string
  onInput?: (event: Event) => void
  disabled?: boolean
  minLength?: number
  placeholder?: string
  variant?: 'auth' | 'shell'
  layout?: 'stack' | 'row'
}

export function FormField(handle: Handle<FormFieldProps>) {
  return () => {
    let { id, label, required = true, hint, error, variant: _variant, layout, autocomplete, onInput, ...input } = handle.props
    return <Field id={id} label={label} required={required} hint={hint} error={error}
      layout={layout === 'row' ? 'row' : 'shell'}
      control={attributes => <TextInput {...attributes} {...input} autoComplete={autocomplete}
        mix={onInput ? on<HTMLInputElement, 'input'>('input', onInput) : undefined} />} />
  }
}
