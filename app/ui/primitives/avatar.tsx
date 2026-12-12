import type { Handle } from 'remix/component'

export function Avatar(handle: Handle<{ name: string; src?: string; size?: 'sm' | 'md' }>) {
  return () => {
    let { name, src, size = 'md' } = handle.props
    let initials = name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase()
    return <span role="img" aria-label={name} className={`relative inline-grid shrink-0 place-items-center overflow-hidden rounded-oai-full bg-oai-bg-secondary text-oai-web-label-sm text-oai-text-primary ${size === 'sm' ? 'size-oai-12' : 'size-oai-16'}`}>
      <span aria-hidden="true">{initials}</span>
      {src ? <img className="absolute inset-0 size-full object-cover" src={src} alt="" /> : null}
    </span>
  }
}
