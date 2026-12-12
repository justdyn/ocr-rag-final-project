import type { Handle, RemixNode } from 'remix/component'
import { PrimitiveIcon } from '../icons.tsx'
import { IconButton } from './button.tsx'

const tones = {
  info: ['Info', 'bg-oai-accent-blue/12', 'text-oai-icon-blue'],
  success: ['CircleCheck', 'bg-oai-accent-green/12', 'text-oai-accent-green'],
  warning: ['Warning', 'bg-oai-accent-orange/12', 'text-oai-icon-orange'],
  error: ['CircleExclamation', 'bg-oai-accent-red/12', 'text-oai-icon-red'],
} as const
type Props = { tone: keyof typeof tones; title: string; children?: RemixNode; action?: RemixNode; onDismiss?: () => void }

export function Alert(handle: Handle<Props>) {
  return () => {
    let { tone, title, children, action, onDismiss } = handle.props
    let [icon, background, color] = tones[tone]
    return <div className={`flex items-start gap-oai-4 rounded-oai-xl p-oai-6 text-oai-text-primary ${background}`}>
      <span className={`mt-oai-1 shrink-0 ${color}`}><PrimitiveIcon name={icon} /></span>
      <div className="min-w-0 flex-1">
        <div role={tone === 'error' ? 'alert' : 'status'}>
          <p className="text-oai-web-body-sm font-semibold">{title}</p>
          {children ? <div className="mt-oai-2 text-oai-web-body-sm">{children}</div> : null}
        </div>
        {action ? <div className="mt-oai-4">{action}</div> : null}
      </div>
      {onDismiss ? <IconButton aria-label={`Dismiss ${title}`} icon={<PrimitiveIcon name="X" />} variant="ghost" size="sm" onClick={onDismiss} /> : null}
    </div>
  }
}
export { Alert as Banner }
