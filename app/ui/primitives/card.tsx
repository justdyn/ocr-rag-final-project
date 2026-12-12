import { on, type Handle, type RemixNode } from 'remix/component'
import { focusRing } from './button.tsx'

type CardProps = {
  children: RemixNode
  variant?: 'default' | 'interactive'
  action?: { href: string; label: string; newTab?: boolean } | { onClick: (event: MouseEvent, trigger: HTMLButtonElement) => void; label: string }
  secondary?: RemixNode
}
export function Card(handle: Handle<CardProps>) {
  return () => {
    let { children, variant = 'default', action, secondary } = handle.props
    if (variant === 'default' || !action) {
      return <div className="min-w-0 rounded-oai-xl border border-oai-border bg-oai-bg-primary p-oai-6">{children}</div>
    }
    let primaryStyle = `flex min-h-11 min-w-0 flex-1 items-center gap-oai-6 rounded-oai-xl p-oai-4 text-start ${focusRing}`
    return <div className="group/card flex min-w-0 items-center rounded-oai-xl bg-oai-bg-tertiary hover:bg-oai-bg-secondary focus-within:bg-oai-bg-secondary">
      {'href' in action
        ? <a href={action.href} aria-label={action.label} className={primaryStyle}
            target={action.newTab ? '_blank' : undefined} rel={action.newTab ? 'noopener' : undefined}
            mix={on('keydown', event => {
              if (event.key === ' ' && !event.repeat) {
                event.preventDefault()
                event.currentTarget.click()
              } else if (event.key === ' ') event.preventDefault()
            })}>{children}</a>
        : <button type="button" aria-label={action.label} className={primaryStyle} mix={on('click', event => action.onClick(event, event.currentTarget))}>{children}</button>}
      {secondary}
    </div>
  }
}
