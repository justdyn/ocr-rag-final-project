import { on, type Handle, type MixInput, type RemixNode } from 'remix/component'
import { Spinner } from './loading.tsx'

const variants = {
  primary: 'border-0 bg-oai-interactive text-oai-text-inverse hover:bg-oai-interactive/85 active:bg-oai-interactive/75',
  secondary: 'bg-oai-bg-tertiary text-oai-text-primary hover:bg-oai-bg-secondary active:bg-oai-bg-secondary',
  outline: 'border border-oai-border text-oai-text-primary hover:bg-oai-bg-tertiary active:bg-oai-bg-secondary',
  ghost: 'border-0 hover:bg-oai-bg-tertiary active:bg-oai-bg-secondary',
  danger: 'bg-oai-accent-red text-oai-action-on-danger hover:bg-oai-accent-red/90 active:bg-oai-accent-red/80',
}
const sizes = {
  sm: ['min-h-oai-16', 'px-oai-6', 'w-oai-16'],
  md: ['min-h-9', 'px-oai-8', 'w-9'],
  lg: ['min-h-11', 'px-oai-button-lg-inline', 'w-11'],
} as const
export const focusOutline = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oai-accent-blue'
// One indicator only: 2px accent-blue outline (3.7:1 on bg/primary). Alias kept for call sites.
export const focusRing = focusOutline

type ButtonOptions = {
  variant?: keyof typeof variants
  size?: keyof typeof sizes
  disabled?: boolean
  loading?: boolean
  type?: 'button' | 'submit' | 'reset'
  onClick?: (event: MouseEvent) => void
  'aria-current'?: 'page' | 'step'
  mix?: MixInput<HTMLButtonElement>
}
type ButtonProps = ButtonOptions & { children: RemixNode; iconLeft?: RemixNode; iconRight?: RemixNode }
type IconButtonProps = ButtonOptions & {
  icon: RemixNode
  'aria-label': string
  'aria-describedby'?: string
  'aria-hidden'?: 'true'
  'data-visible'?: 'true' | 'false'
  'data-glass'?: 'true'
  tabIndex?: number
  className?: string
}

function renderButton(props: ButtonProps | IconButtonProps) {
  let { variant = 'secondary', size = 'md', disabled, loading, type = 'button', onClick } = props
  let host = 'icon' in props ? props : undefined
  let [height, padding, width] = sizes[size]
  return (
    <button type={type} disabled={disabled || loading} aria-busy={loading || undefined}
      aria-current={props['aria-current']} aria-label={host?.['aria-label']} aria-describedby={host?.['aria-describedby']} aria-hidden={host?.['aria-hidden']}
      data-visible={host?.['data-visible']} data-glass={host?.['data-glass']} tabIndex={host?.tabIndex}
      className={`inline-flex shrink-0 items-center justify-center gap-oai-2 rounded-oai-full text-oai-web-body-sm font-semibold disabled:opacity-45 ${focusRing} ${variants[variant]} ${height} ${host ? width : padding} ${host?.className ?? ''}`}
      mix={[props.mix, onClick ? on<HTMLButtonElement, 'click'>('click', onClick) : undefined]}>
      {loading ? <Spinner decorative /> : 'icon' in props ? props.icon : props.iconLeft}
      {'children' in props ? <>{props.children}{props.iconRight}</> : null}
    </button>
  )
}
export function Button(handle: Handle<ButtonProps>) {
  return () => renderButton(handle.props)
}

export function IconButton(handle: Handle<IconButtonProps>) {
  return () => renderButton(handle.props)
}

export function IconLink(handle: Handle<{
  href: string
  label: string
  icon: RemixNode
  variant?: 'outline' | 'ghost'
  'data-glass'?: 'true'
  onClick?: (event: MouseEvent) => void
  mix?: MixInput<HTMLAnchorElement>
}>) {
  return () => {
    const { href, label, icon, variant = 'outline', onClick, mix } = handle.props
    return <a href={href} aria-label={label} title={label} data-glass={handle.props['data-glass']}
      className={`inline-grid size-9 shrink-0 place-items-center rounded-oai-full ${variants[variant]} ${focusRing}`}
      mix={[mix, onClick ? on<HTMLAnchorElement, 'click'>('click', onClick) : undefined]}>{icon}</a>
  }
}
