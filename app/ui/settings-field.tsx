import { on, type Handle } from 'remix/component'
import { FormField } from './primitives/form-field.tsx'
import { TextInput } from './primitives/form-controls.tsx'

type Props = {
  id: string
  name: string
  label: string
  type?: 'email' | 'password' | 'text'
  value: string
  hint?: string
  placeholder?: string
  autocomplete?: string
  minLength?: number
  required?: boolean
  disabled?: boolean
  onInput?: (event: Event) => void
}

export function SettingsField(handle: Handle<Props>) {
  return () => {
    const { id, label, required, hint, onInput, autocomplete, ...input } = handle.props
    return <FormField id={id} label={label} required={required} hint={hint} layout="row"
      control={attributes => <TextInput {...attributes} {...input} autoComplete={autocomplete}
        mix={onInput ? on<HTMLInputElement, 'input'>('input', onInput) : undefined} />} />
  }
}
