import type { Handle, RemixNode } from 'remix/component'

type FieldAttributes = { id: string; required?: boolean; 'aria-invalid'?: true; 'aria-describedby'?: string }
type Props = {
  id: string
  label: string
  hint?: RemixNode
  error?: string
  required?: boolean
  layout?: 'shell' | 'row'
  control: (attributes: FieldAttributes) => RemixNode
}

export function FormField(handle: Handle<Props>) {
  return () => {
    let { id, label, hint, error, required, layout = 'shell', control } = handle.props
    let description = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ')
    return <div className={`grid min-w-0 gap-oai-2 ${layout === 'row' ? 'min-h-[60px] items-center border-b border-oai-border-light py-oai-4 sm:grid-cols-[minmax(8rem,1fr)_minmax(0,2fr)]' : ''}`}>
      <label htmlFor={id} className="self-start text-oai-web-body-sm font-semibold">
        {label}{required ? <span aria-hidden="true"> *</span> : null}
      </label>
      <div className="min-w-0">
        {control({ id, required, 'aria-invalid': error ? true : undefined, 'aria-describedby': description || undefined })}
        {hint ? <p id={`${id}-hint`} className="mt-oai-2 text-oai-web-caption text-oai-text-secondary">{hint}</p> : null}
        {error ? <p id={`${id}-error`} role="alert" className="mt-oai-2 text-oai-web-caption font-semibold">{error}</p> : null}
      </div>
    </div>
  }
}
