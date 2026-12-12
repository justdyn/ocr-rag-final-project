import type { Handle, RemixNode } from 'remix/component'

type BadgeProps = { children: RemixNode; variant?: 'neutral' | 'accent'; size?: 'sm' | 'md' }
export function Badge(handle: Handle<BadgeProps>) {
  return () => {
    let { children, variant = 'neutral', size = 'sm' } = handle.props
    return <span className={`inline-flex items-center rounded-oai-full px-oai-4 font-semibold text-oai-text-primary ${size === 'sm' ? 'min-h-oai-12 text-oai-web-label-sm' : 'min-h-oai-16 text-oai-web-body-sm'} ${variant === 'accent' ? 'bg-oai-accent-blue/15' : 'bg-oai-bg-secondary'}`}>{children}</span>
  }
}
export { Badge as Tag }
