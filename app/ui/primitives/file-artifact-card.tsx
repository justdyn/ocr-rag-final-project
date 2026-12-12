import type { Handle } from 'remix/component'
import { PrimitiveIcon } from '../icons.tsx'
import { focusRing } from './button.tsx'
import { Card } from './card.tsx'

const formats = {
  xlsx: ['Spreadsheet · XLSX', 'FileSpreadsheet', 'bg-oai-accent-green/12 text-oai-accent-green'],
  docx: ['Document · DOCX', 'FileDocument', 'bg-oai-accent-blue/12 text-oai-accent-blue'],
  pdf: ['PDF · PDF', 'FilePdf', 'bg-oai-accent-red/12 text-oai-accent-red'],
} as const

export type FileArtifactKind = keyof typeof formats

export function FileTypeTile(handle: Handle<{ kind: FileArtifactKind }>) {
  return () => {
    let [, icon, tint] = formats[handle.props.kind]
    return <span className={`inline-grid size-oai-20 shrink-0 place-items-center rounded-oai-md ${tint}`}><PrimitiveIcon name={icon} size={24} /></span>
  }
}

type Props = {
  filename: string
  kind: keyof typeof formats
  version?: number
  downloadHref: string
} & ({ previewHref: string } | { onPreview: (event: MouseEvent, trigger: HTMLButtonElement) => void })

export function FileArtifactCard(handle: Handle<Props>) {
  return () => {
    let props = handle.props
    let { filename, version, kind, downloadHref } = props
    let title = filename.replace(/\.(?:xlsx|docx|pdf)$/i, '').replace(/_/g, ' ').trim() || filename
    let [subtitle] = formats[kind]
    let label = `Open ${title}`
    let action = 'previewHref' in props
      ? { href: props.previewHref, label }
      : { onClick: props.onPreview, label }
    return <Card variant="interactive" action={action}
      secondary={<a href={downloadHref} download={filename} aria-label={`Download ${filename}`}
        className={`me-oai-4 inline-grid size-11 shrink-0 place-items-center rounded-oai-full text-oai-icon-primary hover:bg-oai-bg-primary pointer-fine:opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100 any-pointer-coarse:opacity-100 ${focusRing}`}>
        <PrimitiveIcon name="Download" />
      </a>}>
      <FileTypeTile kind={kind} />
      <span className="grid min-w-0 gap-oai-1">
        <span className="truncate text-oai-web-body-sm font-semibold" title={title}>{title}</span>
        <span className="text-oai-web-caption text-oai-text-secondary">{subtitle}{version === undefined ? '' : ` · v${version}`}</span>
      </span>
    </Card>
  }
}
