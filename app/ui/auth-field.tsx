import { clientEntry, on, type Handle } from 'remix/component'
import { Icon } from './icons.tsx'
import { focusOutline } from './primitives/button.tsx'

type Props = {
  id: string
  name: string
  label: string
  type?: 'text' | 'email' | 'password'
  autocomplete: string
  defaultValue?: string
  error?: string
  hint?: string
}

export function AuthField(handle: Handle<Props & { revealed?: boolean }>) {
  return () => {
    let { id, name, label, type = 'text', autocomplete, defaultValue, error, hint, revealed } = handle.props
    let describedBy = [hint && id + '-hint', error && id + '-error'].filter(Boolean).join(' ')
    const input = {
      id, name, autoComplete: autocomplete, defaultValue, required: true, placeholder: ' ',
      'aria-invalid': error ? true as const : undefined, 'aria-describedby': describedBy || undefined,
      className: `peer h-[52px] w-full rounded-full border border-[#949494] bg-transparent px-5 text-base tracking-[-0.16px] text-[#0D0D0D] focus:border-[#0D0D0D] sm:text-[15.6px] [[data-auth-form]_&:-webkit-autofill]:[box-shadow:0_0_0_1000px_#fff_inset] [[data-auth-form]_&:-webkit-autofill]:[-webkit-text-fill-color:#0D0D0D] ${focusOutline} ${type === 'password' ? 'pe-14' : ''}`,
    }
    return <div>
      <div className="relative">
        {type === 'email' ? <input type="email" {...input} />
          : type === 'password' && !revealed ? <input type="password" {...input} />
          : <input type="text" {...input} />}
        <label htmlFor={id}
          className="pointer-events-none absolute start-[15px] top-0 -translate-y-1/2 bg-white px-[5px] text-sm text-[#6B6B6B] peer-placeholder-shown:top-1/2 peer-placeholder-shown:bg-transparent peer-placeholder-shown:text-base peer-focus:top-0 peer-focus:bg-white peer-focus:text-sm">
          {label}
        </label>
      </div>
      {hint && <p id={id + '-hint'} className="mt-1 text-sm text-[#6B6B6B]">{hint}</p>}
      {error && <p id={id + '-error'} role="alert" className="mt-1 text-sm text-[#B42318]">{error}</p>}
    </div>
  }
}

export const AuthPasswordField = clientEntry(import.meta.url, function AuthPasswordField(handle: Handle<Props>) {
  let revealed = false
  return () => <div className="relative">
    <AuthField {...handle.props} type="password" revealed={revealed} />
    <button type="button" aria-controls={handle.props.id} aria-pressed={revealed}
      aria-label={revealed ? 'Hide password' : 'Show password'}
      className={`absolute end-1 top-1 grid size-11 place-items-center rounded-full text-[#0D0D0D] ${focusOutline}`}
      mix={on('click', () => { revealed = !revealed; handle.update() })}>
      <Icon name={revealed ? 'EyeOff' : 'Eye'} size={20} />
    </button>
  </div>
})
