import { css } from 'remix/component'

import { pressSpring } from '../../../utils/motion.ts'

export const composerSectionStyle = css({
  flexShrink: 0,
  width: '100%',
  maxWidth: '100%',
  padding: 0,
})

const mobile = '@media (max-width: 767px)'
const multiline = '&:is([data-multiline="true"], :has([data-composer-attachments]), [data-reviewer-column="sheet-chat"] *)'
const focusRing = { outline: '2px solid var(--color-oai-accent-blue)', outlineOffset: '2px' }
const inputTypography = {
  font: 'inherit',
  fontSize: '16px',
  lineHeight: '24px',
  letterSpacing: '-0.32px',
  border: 0,
}

export const composerPillStyle = css({
  position: 'relative',
  display: 'grid',
  gridTemplateColumns: '36px minmax(0, 1fr) auto',
  alignItems: 'center',
  gap: '0 8px',
  width: '100%',
  minHeight: '56px',
  padding: '9px 10px',
  // Half of the 56px height, so the capsule and the multiline box share one radius.
  borderRadius: '28px',
  // `.oai-glass` paints the material behind the content.
  isolation: 'isolate',
  background: 'transparent',
  '& > [data-glass-surface]': { transformOrigin: 'bottom' },
  '& > button': { gridColumn: 1, gridRow: 1 },
  // Own layer: moving a textarea in the multiline morph measured p95 20.8ms without it, 14.0ms with.
  '& > textarea[name="message"]': { gridColumn: 2, gridRow: 1, padding: 0, willChange: 'transform' },
  '& > div:last-of-type': { gridColumn: 3, gridRow: 1 },
  [multiline]: {
    minHeight: '104px',
    paddingTop: '16px',
    rowGap: '8px',
  },
  [`${multiline} > textarea[name="message"]`]: {
    gridColumn: '1 / -1', gridRow: 2, paddingInline: '10px',
  },
  [`${multiline} > button, ${multiline} > div:last-of-type`]: { gridRow: 3 },
  '& > [data-composer-attachments]': { gridColumn: '1 / -1', gridRow: 1, minWidth: 0 },
  [mobile]: { gridTemplateColumns: '44px minmax(0, 1fr) auto', paddingBlock: '5px' },
})

export const composerIconBtnStyle = css({
  appearance: 'none',
  border: 0,
  margin: 0,
  width: '36px',
  height: '36px',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: '9999px',
  background: 'transparent',
  color: 'var(--color-oai-text-primary)',
  cursor: 'pointer',
  transition: 'background-color 150ms var(--ease-oai-enter), transform 120ms var(--ease-oai-enter)',
  '&:hover': { background: 'var(--color-oai-bg-tertiary)' },
  '&:focus-visible': focusRing,
  [mobile]: { width: '44px', height: '44px' },
  '&:disabled': { opacity: 0.45, cursor: 'not-allowed' },
})

export const composerInputStyle = css({
  ...inputTypography,
  width: '100%',
  minWidth: 0,
  minHeight: '24px',
  maxHeight: '40vh',
  fieldSizing: 'content',
  resize: 'none',
  overflowY: 'auto',
  background: 'transparent',
  color: 'var(--color-oai-text-primary)',
  outline: 'none',
  '&::placeholder': { color: 'var(--color-oai-text-secondary)' },
  [mobile]: { maxHeight: '30vh' },
})

export const composerMeasureStyle = css({
  ...inputTypography,
  position: 'absolute',
  gridColumn: 2,
  insetInline: 0,
  width: '100%',
  top: 0,
  height: '24px',
  padding: 0,
  boxSizing: 'border-box',
  visibility: 'hidden',
  overflow: 'hidden',
  pointerEvents: 'none',
})

export const composerActionsStyle = css({
  justifySelf: 'end',
  display: 'flex',
  alignItems: 'center',
  gap: '6px',
})

export const composerActionPillStyle = css({
  appearance: 'none',
  border: 0,
  margin: 0,
  minHeight: '36px',
  padding: '8px 12px',
  borderRadius: '9999px',
  background: 'var(--color-oai-bg-tertiary)',
  color: 'var(--color-oai-text-primary)',
  font: 'inherit',
  fontSize: '13px',
  fontWeight: 500,
  lineHeight: '20px',
  cursor: 'pointer',
  transition: 'background-color 150ms var(--ease-oai-enter), transform 120ms var(--ease-oai-enter), opacity 120ms var(--ease-oai-enter)',
  '&:hover:not(:disabled), &:focus-visible:not(:disabled)': { background: 'var(--color-oai-border-light)' },
  '&:active:not(:disabled)': { transform: 'scale(0.98)' },
  '&:disabled': { opacity: 0.45, cursor: 'not-allowed' },
  '&:focus-visible': focusRing,
  [mobile]: { minHeight: '44px' },
})

export const sendButtonStyle = css({
  appearance: 'none',
  border: 0,
  margin: 0,
  width: '36px',
  height: '36px',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: '9999px',
  background: 'var(--color-oai-black-primary)',
  color: 'var(--color-oai-text-inverse)',
  cursor: 'pointer',
  transition: `opacity 150ms var(--ease-oai-enter), ${pressSpring}`,
  '@media (prefers-reduced-motion: no-preference)': {
    '&[data-pressed="true"]': { transform: 'scale(0.96)' },
  },
  '&:hover:enabled': { opacity: 0.88 },
  '&:focus-visible': focusRing,
  '&:disabled': { background: 'var(--color-oai-bg-tertiary)', color: 'var(--color-oai-icon-tertiary)', cursor: 'default' },
  [mobile]: { width: '44px', height: '44px' },
})

/** Grayscale status line under the composer — §3.5 shell skin, not Tensho tokens. */
export const composerAttachStripStyle = css({
  display: 'flex',
  flexDirection: 'row',
  flexWrap: 'nowrap',
  gap: '8px',
  margin: 0,
  padding: '10px 12px 2px',
  listStyle: 'none',
  overflowX: 'auto',
})

export const composerThumbStyle = css({
  position: 'relative',
  flexShrink: 0,
  width: '56px',
  height: '56px',
  borderRadius: '12px',
  overflow: 'hidden',
  background: 'var(--color-oai-bg-tertiary)',
  border: '1px solid var(--color-oai-border-heavy)',
  '&[data-failed="true"]': { opacity: 0.72 },
  // Hide + hover-reveal must share this mixin. Each css() is @layer rmx.<hash>;
  // a later layer beats higher-specificity rules in an earlier one, so putting
  // opacity:0 on the button mixin made :hover { opacity:1 } here a no-op.
  '& [data-thumb-remove]': { opacity: 0 },
  '&:hover [data-thumb-remove], &:focus-within [data-thumb-remove]': {
    opacity: 1,
  },
})

export const composerThumbImgStyle = css({
  display: 'block',
  width: '100%',
  height: '100%',
  objectFit: 'cover',
})

export const composerThumbIconWrapStyle = css({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '100%',
  height: '100%',
  color: 'var(--color-oai-text-tertiary)',
})

export const composerThumbOverlayStyle = css({
  position: 'absolute',
  inset: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'rgba(13, 13, 13, 0.42)',
  pointerEvents: 'none',
})

/** Hover-revealed remove — CSS opacity only (no Framer Motion). §3.5 grayscale. */
export const composerThumbRemoveStyle = css({
  appearance: 'none',
  position: 'absolute',
  top: '4px',
  right: '4px',
  zIndex: 2,
  width: '20px',
  height: '20px',
  margin: 0,
  padding: 0,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  border: 0,
  borderRadius: '9999px',
  background: 'rgba(13, 13, 13, 0.78)',
  color: '#ffffff',
  cursor: 'pointer',
  transition: 'opacity 150ms var(--ease-oai-enter)',
  '&:focus-visible': {
    opacity: 1,
    outline: '2px solid #ffffff',
    outlineOffset: '1px',
  },
})

/** Click-to-preview target — fills the thumb behind the hover-revealed remove X. */
export const composerThumbOpenStyle = css({
  appearance: 'none',
  display: 'block',
  width: '100%',
  height: '100%',
  margin: 0,
  padding: 0,
  border: 0,
  background: 'transparent',
  cursor: 'pointer',
  font: 'inherit',
  '&:focus-visible': {
    outline: '2px solid var(--color-oai-accent-blue)',
    outlineOffset: '1px',
  },
})

/**
 * Preview lightbox. popover="auto" gives top layer + Escape/outside-click light dismiss.
 * Centering lives under &:popover-open — an unconditional author `display` would
 * override the UA's closed-popover display:none and blanket the page with the backdrop.
 */
export const composerPreviewBackdropStyle = css({
  position: 'fixed',
  inset: 0,
  width: '100%',
  height: '100%',
  margin: 0,
  border: 0,
  padding: 0,
  overflow: 'hidden',
  background: 'rgba(13, 13, 13, 0.55)',
  '&:popover-open': {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  '&::backdrop': { background: 'transparent' },
})

export const composerPreviewPanelStyle = css({
  display: 'flex',
  flexDirection: 'column',
  width: 'min(920px, calc(100vw - 32px))',
  height: 'min(82vh, 720px)',
  borderRadius: '16px',
  border: '1px solid var(--color-oai-border-heavy)',
  background: 'var(--color-oai-bg-primary)',
  overflow: 'hidden',
  boxShadow: '0 24px 64px rgba(0, 0, 0, 0.28)',
})

export const composerPreviewHeaderStyle = css({
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  padding: '10px 12px',
  borderBottom: '1px solid var(--color-oai-border-light)',
  flexShrink: 0,
})

export const composerPreviewTitleStyle = css({
  flex: 1,
  minWidth: 0,
  margin: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontSize: '13px',
  lineHeight: '18px',
  color: 'var(--color-oai-text-primary)',
})

export const composerPreviewCloseStyle = css({
  appearance: 'none',
  width: '24px',
  height: '24px',
  margin: 0,
  padding: 0,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  border: 0,
  borderRadius: '9999px',
  background: 'rgba(13, 13, 13, 0.78)',
  color: '#ffffff',
  cursor: 'pointer',
  flexShrink: 0,
  '&:focus-visible': {
    outline: '2px solid var(--color-oai-accent-blue)',
    outlineOffset: '1px',
  },
})

export const composerPreviewBodyStyle = css({
  flex: 1,
  minHeight: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'var(--color-oai-bg-tertiary)',
  overflow: 'hidden',
})

export const composerPreviewImgStyle = css({
  display: 'block',
  maxWidth: '100%',
  maxHeight: '100%',
  objectFit: 'contain',
})

/** Native viewer chrome (zoom/download for PDFs, text for txt/md) comes free. */
export const composerPreviewFrameStyle = css({
  width: '100%',
  height: '100%',
  border: 0,
  background: '#ffffff',
})
