import { css } from 'remix/component'

/** SPJ Review panel styles (grayscale shell language, §3.5). */

export const spjReviewRootStyle = css({
  padding: 'clamp(12px, 2.5vw, 28px)',
  background: 'var(--color-oai-bg-primary)',
  display: 'flex',
  flexDirection: 'column',
  gap: '28px',
  width: '100%',
  boxSizing: 'border-box',
  color: 'var(--color-oai-text-primary)',
  fontFamily: 'var(--font-sans)',
})

export const spjReviewHeaderStyle = css({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: '12px',
  paddingBottom: '12px',
  borderBottom: '1px solid var(--color-oai-border-light)',
})

export const spjReviewTitleStyle = css({
  margin: 0,
  fontSize: '20px',
  fontWeight: 600,
  lineHeight: '28px',
  letterSpacing: '-0.27px',
  color: 'var(--color-oai-text-primary)',
})

export const spjReviewActionsStyle = css({
  display: 'inline-flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: '8px',
})

export const spjReviewDownloadStyle = css({
  appearance: 'none',
  margin: 0,
  minHeight: '36px',
  padding: '8px 16px',
  borderRadius: '9999px',
  border: '1px solid var(--color-oai-border-heavy)',
  background: 'var(--color-oai-bg-primary)',
  color: 'var(--color-oai-text-primary)',
  font: 'inherit',
  fontSize: '14px',
  lineHeight: '20px',
  cursor: 'pointer',
  textDecoration: 'none',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  transition:
    'background-color 150ms var(--ease-oai-enter), transform 120ms var(--ease-oai-enter), opacity 120ms var(--ease-oai-enter)',
  '&:hover:not(:disabled), &:focus-visible:not(:disabled)': { background: 'var(--color-oai-bg-tertiary)' },
  '&:focus-visible': { outline: '2px solid var(--color-oai-accent-blue)', outlineOffset: '2px' },
  '&:active:not(:disabled)': { transform: 'scale(0.98)' },
  '&:disabled, &[data-disabled="true"]': { opacity: 0.4, cursor: 'not-allowed', color: 'var(--color-oai-text-secondary)', pointerEvents: 'none' },
})

export const spjReviewTableStyle = css({
  display: 'flex',
  flexDirection: 'column',
  width: '100%',
  border: '1px solid var(--color-oai-border-light)',
  borderRadius: '10px',
  overflowX: 'auto',
  background: '#fff',
})

export const spjReviewHeaderRowStyle = css({
  display: 'grid',
  minWidth: '540px',
  gridTemplateColumns: 'minmax(0, 1fr) 80px 120px 120px',
  gap: '12px',
  alignItems: 'center',
  padding: '10px 12px',
  fontSize: '13px',
  fontWeight: 500,
  color: 'var(--color-oai-text-tertiary)',
  background: 'var(--color-oai-bg-tertiary)',
  borderBottom: '1px solid var(--color-oai-border-light)',
})

export const spjReviewRowStyle = css({
  display: 'grid',
  minWidth: '540px',
  gridTemplateColumns: 'minmax(0, 1fr) 80px 120px 120px',
  gap: '12px',
  alignItems: 'center',
  padding: '12px 12px',
  borderBottom: '1px solid var(--color-oai-border-light)',
  borderRadius: 0,
  transition: 'background-color 120ms var(--ease-oai-enter)',
  '&:last-child': { borderBottom: 0 },
  '&:hover': { background: 'var(--color-oai-bg-tertiary)' },
})

export const spjReviewCellDescStyle = css({
  display: 'flex',
  alignItems: 'flex-start',
  flexDirection: 'column',
  gap: '4px',
  minWidth: 0,
})

export const spjReviewDescStyle = css({
  margin: 0,
  fontSize: '14px',
  lineHeight: '20px',
  color: 'var(--color-oai-text-primary)',
  overflowWrap: 'anywhere',
})

export const spjReviewCellNumberStyle = css({
  margin: 0,
  fontSize: '14px',
  lineHeight: '20px',
  color: 'var(--color-oai-text-primary)',
  fontVariantNumeric: 'tabular-nums',
  textAlign: 'right',
  whiteSpace: 'nowrap',
})

export const spjReviewTotalStyle = css({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'flex-end',
  gap: '12px',
  padding: '16px 12px',
  fontSize: '15px',
  fontWeight: 600,
  lineHeight: '22px',
  color: 'var(--color-oai-text-primary)',
  background: 'var(--color-oai-bg-tertiary)',
  borderTop: '1px solid var(--color-oai-border-light)',
})

export const spjReviewTotalValueStyle = css({
  fontVariantNumeric: 'tabular-nums',
})

export const spjReviewEmptyStyle = css({
  margin: '32px 0',
  textAlign: 'center',
  fontSize: '14px',
  lineHeight: '20px',
  color: 'var(--color-oai-text-tertiary)',
})

export const spjReviewWorkspaceStyle = css({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: '24px',
  alignItems: 'start',
})
