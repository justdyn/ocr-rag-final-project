import { css } from 'remix/component'

export const spjDraftOverlayStyle = css({
  position: 'fixed', inset: 0, zIndex: 1000, display: 'none', placeItems: 'center',
  padding: 0, background: 'rgba(0, 0, 0, 0.42)',
  '&[data-open=true]': { display: 'grid' },
  '@media (min-width: 640px)': { padding: '16px' },
})
export const spjDraftDialogStyle = css({
  display: 'flex', flexDirection: 'column', width: '100%', maxWidth: '960px', height: '100dvh', maxHeight: '100dvh',
  minHeight: 0, minWidth: 0, overflow: 'hidden', border: '1px solid var(--color-oai-border-light)', borderRadius: '20px',
  background: 'var(--color-oai-bg-primary)', color: 'var(--color-oai-text-primary)',
  boxShadow: 'var(--shadow-oai-01)',
  // Size is fixed and overflow already hidden, so strict containment only stops step renders relaying out the chat behind (~100ms frames).
  contain: 'strict',
  '@media (max-width: 639px)': { borderRadius: 0 },
  '@media (min-width: 640px)': { height: 'min(760px, calc(100dvh - 32px))', maxHeight: 'calc(100dvh - 32px)' },
})
export const spjDraftHeaderStyle = css({
  display: 'flex', flex: 'none', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
  padding: '12px 16px', borderBottom: '1px solid var(--color-oai-border-light)',
  '& h2': { margin: 0, fontSize: 'var(--text-oai-web-heading-2)', fontWeight: 600, lineHeight: 'var(--text-oai-web-heading-2--line-height)' },
  '& a': { display: 'inline-flex', alignItems: 'center', minHeight: '44px', color: 'inherit', fontSize: 'var(--text-oai-web-body-sm)', textDecoration: 'underline', textUnderlineOffset: '3px' },
})
export const spjDraftBodyStyle = css({
  flex: '1 1 auto', minHeight: 0, overflowY: 'auto', overflowX: 'hidden',
  overscrollBehavior: 'contain', padding: '16px',
  // Windows Chrome draws arrow buttons even with scrollbar-width: thin; the webkit pseudos drop them.
  '&::-webkit-scrollbar': { width: '8px' },
  '&::-webkit-scrollbar-button': { display: 'none' },
  '&::-webkit-scrollbar-thumb': { borderRadius: '9999px', background: 'var(--color-oai-border-heavy)' },
  '& h3': { margin: '0 0 12px', fontSize: '1.125rem', fontWeight: 650 },
  '@media (min-width: 640px)': { padding: '24px' },
})
export const spjDraftFieldsStyle = css({
  display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '16px',
  '& label': { display: 'grid', alignContent: 'start', gap: '6px', minWidth: 0, fontSize: 'var(--text-oai-web-body-sm)', fontWeight: 500 },
  '& input[type=file]': { display: 'block', minWidth: 0, width: '100%', minHeight: '40px' },
})
export const spjDraftFooterStyle = css({
  display: 'flex', flex: 'none', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px',
  padding: '12px 16px max(12px, env(safe-area-inset-bottom))', borderTop: '1px solid var(--color-oai-border-light)',
  '& button': { minHeight: '44px', paddingInline: '16px' },
  '@media (min-width: 640px)': { padding: '12px 24px' },
})
