import { css, type Handle } from 'remix/component'

import { routes } from '../routes.ts'
import type { SpjOutput } from '../utils/chat-types.ts'
import { Icon } from './icons.tsx'

const cardsStyle = css({
  display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
  gap: '8px', marginBlock: '12px',
})
const cardStyle = css({
  display: 'grid', gridTemplateColumns: '20px minmax(0, 1fr) auto', alignItems: 'center', gap: '10px',
  minWidth: 0, padding: '12px', border: '1px solid var(--home-border)', borderRadius: '10px',
  background: 'var(--home-bg)', color: 'var(--home-fg)', textDecoration: 'none',
  '&:focus-visible': { outline: '2px solid var(--home-fg)', outlineOffset: '2px' },
  '@media (hover: hover)': { '&:hover': { background: 'var(--home-surface)' } },
})
const compactStyle = css({
  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
  padding: '8px 0', borderBottom: '1px solid var(--home-border)', color: 'var(--home-fg)',
  textDecoration: 'none', '&:focus-visible': { outline: '2px solid var(--home-fg)', outlineOffset: '2px' },
})
const nameStyle = css({ minWidth: 0, overflowWrap: 'anywhere', fontSize: '0.875rem', fontWeight: 500 })
const metaStyle = css({ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--home-subtle)', fontSize: '0.75rem' })
const badgeStyle = css({ padding: '2px 6px', border: '1px solid var(--home-border)', borderRadius: '9999px', whiteSpace: 'nowrap' })

function fileLabel(kind: SpjOutput['files'][number]['kind']): string {
  return kind === 'xlsx' ? 'SPBY' : kind === 'docx' ? 'SPJ' : 'Draft SPJ'
}

export function humanFileSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`
  let units = ['KB', 'MB', 'GB']
  let value = bytes / 1000
  for (let unit of units) {
    if (value < 1000 || unit === 'GB') return `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(value)} ${unit}`
    value /= 1000
  }
  return `${bytes} B`
}

export type ChatFileCardsProps = { output: SpjOutput; compact?: boolean }

export function ChatFileCards(handle: Handle<ChatFileCardsProps>) {
  return () => {
    let { output, compact = false } = handle.props
    return <div mix={compact ? undefined : cardsStyle}>
      {output.files.map((file) => (
        <a
          key={file.kind}
          href={routes.spjOutput.file.href({ outputId: output.id, kind: file.kind })}
          download
          aria-label={`Unduh ${file.filename}`}
          mix={compact ? compactStyle : cardStyle}
        >
          {!compact ? <Icon name="FileDocument" size={20} /> : null}
          <span mix={nameStyle}>
            {!compact ? <><strong>{fileLabel(file.kind)}</strong><br /></> : null}
            {file.filename}
          </span>
          <span mix={metaStyle}>
            {humanFileSize(file.size)} <span mix={badgeStyle}>v{output.version}</span>
          </span>
        </a>
      ))}
    </div>
  }
}
