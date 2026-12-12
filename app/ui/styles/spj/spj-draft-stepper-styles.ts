import { css } from 'remix/component'

export const spjDraftOverlayStyle = css({
  position: 'fixed', inset: 0, zIndex: 1000, display: 'grid', placeItems: 'center',
  padding: '16px', background: 'rgba(0, 0, 0, 0.42)',
})
export const spjDraftDialogStyle = css({
  display: 'flex', flexDirection: 'column', width: '100%', maxWidth: '960px', maxHeight: '85vh',
  minHeight: 0, overflow: 'hidden', border: '1px solid var(--color-oai-border-light)', borderRadius: '20px',
  background: 'var(--color-oai-bg-primary)', color: 'var(--color-oai-text-primary)',
  boxShadow: 'var(--shadow-oai-01)',
})
export const spjDraftHeaderStyle = css({
  display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px',
  padding: '20px 24px 12px', borderBottom: '1px solid var(--color-oai-border-light)',
  '& h2': { margin: 0, fontSize: 'var(--text-oai-web-heading-2)', fontWeight: 600, lineHeight: 'var(--text-oai-web-heading-2--line-height)' },
  '& a': { color: 'inherit', fontSize: 'var(--text-oai-web-body-sm)', textUnderlineOffset: '3px' },
})
export const spjDraftStepNavStyle = css({
  padding: '12px 24px', overflowX: 'auto', borderBottom: '1px solid var(--color-oai-border-light)',
  '& ol': { display: 'flex', gap: '8px', margin: 0, padding: 0, listStyle: 'none' },
  '& li > *': {
    display: 'inline-flex', alignItems: 'center', gap: '8px', minHeight: '40px', padding: '8px 12px', border: 0, borderRadius: 'var(--radius-oai-full)',
    background: 'transparent', color: 'var(--color-oai-text-secondary)', font: 'inherit', whiteSpace: 'nowrap',
  },
  '& button': { cursor: 'pointer' },
  '& button:hover': { background: 'var(--color-oai-bg-tertiary)', color: 'var(--color-oai-text-primary)' },
  '& button:focus-visible': { outline: '2px solid var(--color-oai-accent-blue)', outlineOffset: '2px' },
  '& [data-step-marker]': {
    display: 'inline-grid', placeItems: 'center', width: '16px', height: '16px', borderRadius: 'var(--radius-oai-full)',
    border: '1.5px solid var(--color-oai-text-tertiary)', boxSizing: 'border-box',
  },
  '& [data-state=completed] [data-step-marker]': { background: 'var(--color-oai-text-secondary)', borderColor: 'var(--color-oai-text-secondary)', color: 'var(--color-oai-bg-primary)' },
  '& [data-state=current] > *': { background: 'var(--color-oai-bg-secondary)', color: 'var(--color-oai-text-primary)', fontWeight: 600 },
  '& [data-state=current] [data-step-marker]': { background: 'var(--color-oai-text-primary)', borderColor: 'var(--color-oai-text-primary)' },
})
export const spjDraftBodyStyle = css({
  flex: '1 1 auto', minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', padding: '20px 24px',
  '& h3': { margin: '0 0 12px', fontSize: '1rem', fontWeight: 650 },
})
export const spjDraftFieldsStyle = css({
  display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: '16px',
  '& label': { display: 'grid', gap: '6px', minWidth: 0, fontSize: 'var(--text-oai-web-body-sm)', fontWeight: 500 },
})
export const spjDraftTabsStyle = css({
  display: 'flex', gap: '8px', marginBlockEnd: '16px', overflowX: 'auto',
  '& button': { minHeight: '40px', padding: '8px 12px', border: 0, borderRadius: 'var(--radius-oai-md)', background: 'transparent', color: 'var(--color-oai-text-secondary)', font: 'inherit', whiteSpace: 'nowrap', cursor: 'pointer' },
  '& button[aria-selected="true"]': { background: 'var(--color-oai-bg-secondary)', color: 'var(--color-oai-text-primary)', fontWeight: 600 },
  '& button:hover:not([aria-selected=true], [aria-current=step])': { background: 'var(--color-oai-bg-tertiary)' },
  '& button:focus-visible': { outline: '2px solid var(--color-oai-accent-blue)', outlineOffset: '2px' },
})
export const spjDraftLineStyle = css({
  display: 'grid', gridTemplateColumns: 'minmax(140px, 1fr) minmax(72px, 100px) minmax(120px, 160px)',
  gap: '12px', alignItems: 'end', paddingBlock: '12px', borderBottom: '1px solid var(--color-oai-border-light)',
  '& label': { display: 'grid', gap: '6px', minWidth: 0, fontSize: '0.8125rem' },
  '@media (max-width: 560px)': { gridTemplateColumns: 'minmax(0, 1fr) minmax(72px, 0.5fr)', '& label:first-child': { gridColumn: '1 / -1' } },
})
export const spjDraftFooterStyle = css({
  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap',
  padding: '12px 24px 20px', borderTop: '1px solid var(--color-oai-border-light)',
})
