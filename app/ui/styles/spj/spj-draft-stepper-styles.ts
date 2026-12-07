import { css } from 'remix/component'

export const spjDraftOverlayStyle = css({
  position: 'fixed', inset: 0, zIndex: 1000, display: 'grid', placeItems: 'center',
  padding: '16px', background: 'rgba(0, 0, 0, 0.42)',
})
export const spjDraftDialogStyle = css({
  display: 'flex', flexDirection: 'column', width: '100%', maxWidth: '960px', maxHeight: '85vh',
  minHeight: 0, overflow: 'hidden', border: '1px solid var(--home-border)', borderRadius: '20px',
  background: 'var(--home-bg)', color: 'var(--home-fg)',
  boxShadow: '0 18px 60px rgba(0, 0, 0, 0.18)',
})
export const spjDraftHeaderStyle = css({
  display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px',
  padding: '20px 24px 12px', borderBottom: '1px solid var(--home-border)',
  '& h2': { margin: 0, fontSize: '1.25rem', fontWeight: 650, lineHeight: 1.25 },
  '& a': { color: 'inherit', fontSize: '0.875rem', textUnderlineOffset: '3px' },
})
export const spjDraftStepNavStyle = css({
  display: 'flex', gap: '8px', padding: '12px 24px', overflowX: 'auto', borderBottom: '1px solid var(--home-border)',
  '& button': {
    minHeight: '40px', padding: '8px 12px', border: '1px solid var(--home-border)', borderRadius: '9999px',
    background: 'var(--home-bg)', color: 'var(--home-subtle)', font: 'inherit', whiteSpace: 'nowrap', cursor: 'pointer',
  },
  '& button[aria-current="step"]': { background: 'var(--home-fg)', color: 'var(--home-bg)', borderColor: 'var(--home-fg)' },
  '& button:focus-visible': { outline: '2px solid var(--home-fg)', outlineOffset: '2px' },
})
export const spjDraftBodyStyle = css({
  flex: '1 1 auto', minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', padding: '20px 24px',
  '& h3': { margin: '0 0 12px', fontSize: '1rem', fontWeight: 650 },
})
export const spjDraftFieldsStyle = css({
  display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: '16px',
  '& label': { display: 'grid', gap: '6px', minWidth: 0, fontSize: '0.875rem', fontWeight: 500 },
  '& input, & textarea, & select': {
    boxSizing: 'border-box', width: '100%', minWidth: 0, minHeight: '44px', padding: '9px 11px',
    border: '1px solid var(--home-border-strong)', borderRadius: '10px', background: 'var(--home-bg)',
    color: 'var(--home-fg)', font: 'inherit', fontSize: '1rem',
  },
  '& :focus-visible': { outline: '2px solid var(--home-fg)', outlineOffset: '2px' },
})
export const spjDraftTabsStyle = css({
  display: 'flex', gap: '8px', marginBlockEnd: '16px', overflowX: 'auto',
  '& button': { minHeight: '40px', padding: '8px 12px', border: '1px solid var(--home-border)', borderRadius: '10px', background: 'var(--home-bg)', color: 'var(--home-fg)', font: 'inherit', whiteSpace: 'nowrap', cursor: 'pointer' },
  '& button[aria-selected="true"]': { borderColor: 'var(--home-fg)', fontWeight: 650 },
  '& button:focus-visible': { outline: '2px solid var(--home-fg)', outlineOffset: '2px' },
})
export const spjDraftLineStyle = css({
  display: 'grid', gridTemplateColumns: 'minmax(140px, 1fr) minmax(72px, 100px) minmax(120px, 160px)',
  gap: '12px', alignItems: 'end', paddingBlock: '12px', borderBottom: '1px solid var(--home-border)',
  '& label': { display: 'grid', gap: '6px', minWidth: 0, fontSize: '0.8125rem' },
  '& input': { boxSizing: 'border-box', width: '100%', minWidth: 0, minHeight: '40px', padding: '8px', border: '1px solid var(--home-border-strong)', borderRadius: '8px', background: 'var(--home-bg)', color: 'var(--home-fg)', font: 'inherit', fontSize: '1rem' },
  '@media (max-width: 560px)': { gridTemplateColumns: 'minmax(0, 1fr) minmax(72px, 0.5fr)', '& label:first-child': { gridColumn: '1 / -1' } },
})
export const spjDraftFooterStyle = css({
  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap',
  padding: '12px 24px 20px', borderTop: '1px solid var(--home-border)',
  '& button': { minHeight: '40px', padding: '9px 16px', border: '1px solid var(--home-border-strong)', borderRadius: '9999px', background: 'var(--home-bg)', color: 'var(--home-fg)', font: 'inherit', fontWeight: 600, cursor: 'pointer' },
  '& button[data-primary]': { background: 'var(--home-fg)', color: 'var(--home-bg)', borderColor: 'var(--home-fg)' },
  '& button:disabled': { opacity: 0.55, cursor: 'not-allowed' },
  '& button:focus-visible': { outline: '2px solid var(--home-fg)', outlineOffset: '2px' },
})
export const spjDraftAlertStyle = css({
  margin: '0 24px 12px', padding: '10px 12px', border: '1px solid var(--home-border-strong)', borderRadius: '10px',
  background: 'var(--home-surface)', color: 'var(--home-fg)', fontSize: '0.875rem',
})
