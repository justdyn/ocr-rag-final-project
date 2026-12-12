import { css } from 'remix/component'

import { NAV_DESKTOP_MIN_PX } from '../../../utils/chat-shell-sidebar.ts'

export const mainStyle = css({
  display: 'flex',
  flexDirection: 'column',
  flex: '1 1 auto',
  minWidth: 0,
  position: 'relative',
  // No horizontal padding here — the thread scroller must be full-bleed so the
  // scrollbar sits on the main-panel right edge (ChatGPT pattern), not beside
  // the max-width message column. Padding lives on the centered inner column.
  overflow: 'hidden',
  '&[data-reviewer-column="full"]': { display: 'none' },
  '&[data-reviewer-column="full-chat"]': { display: 'flex', position: 'absolute', left: '50%', top: 'auto', bottom: 'var(--reviewer-bottom-chrome)', width: 'min(700px, calc(100% - 48px))', height: 'var(--reviewer-card-height)', zIndex: 31, translate: 'calc(-50% + var(--reviewer-chat-x, 0px)) var(--reviewer-chat-y, 0px)', border: '1px solid var(--color-oai-border)', borderRadius: '20px', background: 'var(--color-oai-bg-primary)', boxShadow: 'var(--shadow-oai-01)', overflow: 'clip' },
  '&[data-reviewer-column="sheet-chat"]': { '--reviewer-chat-scroll-top': '0px', display: 'flex', position: 'fixed', left: 0, right: 0, bottom: 0, width: '100%', height: '85dvh', maxHeight: '85dvh', zIndex: 41, transform: 'translateY(0)', borderRadius: '16px 16px 0 0', background: 'var(--color-oai-bg-primary)', boxShadow: 'var(--shadow-oai-01)', overflow: 'clip', paddingBottom: 'env(safe-area-inset-bottom)' },
  '@media (max-width: 1023px)': { '&[data-reviewer-column="split"]': { display: 'none' } },
  '@media (max-width: 767px)': { '&[data-reviewer-column="full-chat"]': { display: 'none' } },
})

export const reviewerHostStyle = css({
  display: 'grid', gridTemplateRows: 'minmax(0, 1fr)', gridTemplateColumns: 'minmax(0, 1fr) 0px', flex: '1 1 auto', minWidth: 0, minHeight: 0, position: 'relative', overflow: 'clip',
  '&[data-reviewer="full-chat"]': {
    '--reviewer-chat-scroll-top': '48px',
    '--reviewer-bottom-chrome': '12px',
    '--reviewer-top-chrome': '56px',
    '--reviewer-card-height': 'min(60%, calc(100% - var(--reviewer-top-chrome) - var(--reviewer-bottom-chrome)))',
  },
  '&[data-reviewer="full-chat"][data-reviewer-sheet], &[data-reviewer="full-chat"]:has([data-reviewer-pane="xlsx"])': { '--reviewer-bottom-chrome': '56px', '--reviewer-top-chrome': '96px' },
  '&[data-card-opening] > [data-reviewer-column="full-chat"], &[data-card-opening] > [data-floating-chat]': { opacity: 0 },
  '&[data-preview-opening] > [data-file-reviewer], & [data-reviewer-incoming]': { opacity: 0 },
  '@media (prefers-reduced-motion: no-preference)': {
    '&[data-reviewer-track-motion]:not([data-reviewer="none"])': {
      transition: 'grid-template-columns var(--motion-base) var(--ease-out)',
    },
  },
  '&[data-reviewer="split"]': { gridTemplateColumns: 'minmax(456px, 1fr) clamp(420px, var(--reviewer-width, 100%), max(420px, calc(100% - 456px)))' },
  '&[data-reviewer="full"], &[data-reviewer="full-chat"]': { gridTemplateColumns: '0px minmax(0, 1fr)' },
  '&[data-reviewer="sheet-chat"]': { gridTemplateColumns: 'minmax(0, 1fr) 0px' },
  '& [data-floating-chat]': {
    left: '50%',
    bottom: 'calc(var(--reviewer-bottom-chrome) + var(--reviewer-card-height) - 48px)',
    translate: 'calc(-50% + var(--reviewer-chat-x, 0px)) var(--reviewer-chat-y, 0px)',
    cursor: 'grab', touchAction: 'none', userSelect: 'none',
    '&[data-dragging]': { cursor: 'grabbing' },
  },
  '&[data-reviewer="sheet-chat"] [data-file-reviewer]': { position: 'absolute', inset: 0, zIndex: 1, border: 0 },
  '& [data-reviewer-resize-shield]': { display: 'none' },
  '&[data-reviewer-resizing]': { userSelect: 'none', cursor: 'col-resize', transition: 'none', '& [data-reviewer-resize-shield]': { display: 'block', position: 'absolute', inset: 0, zIndex: 29 } },
  '& [data-file-reviewer][data-preview-hidden]': { display: 'none' },
  '@media (max-width: 1023px)': { '&[data-reviewer="split"]': { gridTemplateColumns: '0px minmax(0, 1fr)', '& [aria-label="Resize preview"]': { display: 'none' } } },
})

export const mainHeaderStyle = css({
  display: 'flex',
  '[data-reviewer-column="full-chat"] > &, [data-reviewer-column="sheet-chat"] > &': {
    display: 'none',
  },
  alignItems: 'center',
  justifyContent: 'space-between',
  height: '52px',
  padding: '8px 15px',
  flexShrink: 0,
  zIndex: 2,
  background: 'var(--color-oai-bg-primary)',
  gap: '8px',
  // Shared shell overlay (glassChrome): the bar leaves document flow so the
  // scroller runs full-height beneath it and content stays visible as it
  // passes under the chips. Non-glass headers stay in-flow.
  '&[data-glass="true"]': {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    background: 'transparent',
  },
})

/** Toggle + title share one flex row so the mobile open control never overlaps Remix. */
export const headerLeadingStyle = css({
  display: 'flex',
  alignItems: 'center',
  gap: '4px',
  minWidth: 0,
  flex: '1 1 auto',
})

/**
 * Shared shell header chip (data-glass="true") — solid page-color material:
 * opaque --color-oai-bg-primary fill, no hairline/ring/highlight/shadow. Hover and focus
 * are pinned to the same fill so the chip never flips material over the
 * transparent overlay bar; the base flat hover still serves non-glass chips.
 */
const glassChipSolid = {
  background: 'var(--color-oai-bg-primary)',
  boxShadow: 'none',
  '&:hover, &:focus-visible': { background: 'var(--color-oai-bg-primary)' },
}

/** Mobile-only open control — desktop uses the in-sidebar collapse controls. */
export const headerSidebarOpenStyle = css({
  appearance: 'none',
  border: 0,
  margin: 0,
  padding: 0,
  width: '36px',
  height: '36px',
  flexShrink: 0,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: '8px',
  background: 'transparent',
  color: 'var(--color-oai-text-primary)',
  cursor: 'pointer',
  transition: 'background-color 150ms var(--ease-oai-enter), transform 120ms var(--ease-oai-enter)',
  '&:hover, &:focus-visible': { background: 'var(--color-oai-bg-tertiary)' },
  '&:focus-visible': { outline: '2px solid var(--color-oai-accent-blue)', outlineOffset: '2px' },
  '&:active': { transform: 'scale(0.96)' },
  '&[data-glass="true"]': glassChipSolid,
  [`@media (min-width: ${NAV_DESKTOP_MIN_PX}px)`]: { display: 'none' },
})

export const modelSelectorStyle = css({
  appearance: 'none',
  border: 0,
  margin: 0,
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  minHeight: '36px',
  padding: '3px 10px',
  borderRadius: '8px',
  background: 'transparent',
  color: 'var(--color-oai-text-primary)',
  cursor: 'pointer',
  font: 'inherit',
  transition: 'background-color 150ms var(--ease-oai-enter)',
  '&:hover, &:focus-visible': { background: 'var(--color-oai-bg-tertiary)' },
  '&:focus-visible': { outline: '2px solid var(--color-oai-accent-blue)', outlineOffset: '2px' },
  '&[data-glass="true"]': glassChipSolid,
  '&[hidden]': { display: 'none' },
  '&[title]': { minWidth: 0, cursor: 'inherit' },
  '&:is(button):focus-visible': { outline: '2px solid var(--color-oai-accent-blue)', outlineOffset: '2px' },
})

export const modelSelectorWrapStyle = css({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'start',
  minWidth: 0,
})

export const modelDropdownStyle = css({
  width: '100%',
  minWidth: 0,
  marginBlockStart: '6px',
  padding: '8px',
  borderRadius: '12px',
  border: '1px solid var(--color-oai-border-light)',
  background: 'var(--color-oai-bg-primary)',
  boxShadow: '0 12px 40px rgba(15, 23, 42, 0.12)',
  display: 'none',
  flexDirection: 'column',
  gap: '8px',
  '&[data-open="true"]': { display: 'flex' },
})

export const modelSearchStyle = css({
  appearance: 'none',
  width: '100%',
  margin: 0,
  border: '1px solid var(--color-oai-border-light)',
  borderRadius: '8px',
  padding: '8px 10px',
  background: 'var(--color-oai-bg-primary)',
  color: 'var(--color-oai-text-primary)',
  font: 'inherit',
  fontSize: '14px',
  lineHeight: '20px',
  '&:focus-visible': { outline: '2px solid var(--color-oai-accent-blue)', outlineOffset: '1px' },
})

export const modelListStyle = css({
  // Cap at 280px on desktop; on short / keyboard-shrunk viewports fit under the
  // header (52) + gaps/search chrome (~144) so the list stays usable.
  maxHeight: 'min(280px, calc(100dvh - 52px - 144px))',
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  display: 'flex',
  flexDirection: 'column',
  gap: '2px',
  '& [data-status]': {
    padding: '10px 8px',
    fontSize: '13px',
    color: 'var(--color-oai-text-tertiary)',
  },
})

export const modelOptionStyle = css({
  appearance: 'none',
  border: 0,
  margin: 0,
  width: '100%',
  textAlign: 'left',
  display: 'flex',
  flexDirection: 'column',
  gap: '2px',
  padding: '8px 10px',
  borderRadius: '8px',
  background: 'transparent',
  color: 'var(--color-oai-text-primary)',
  cursor: 'pointer',
  font: 'inherit',
  '&:hover, &:focus-visible': {
    background: 'var(--color-oai-bg-tertiary)',
  },
  '&:focus-visible': { outline: '2px solid var(--color-oai-accent-blue)', outlineOffset: '-2px' },
  '&[data-selected="true"]': {
    background: 'var(--color-oai-bg-tertiary)',
  },
  '& > span:last-child': {
    fontSize: '12px',
    lineHeight: '16px',
    color: 'var(--color-oai-text-tertiary)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
})

export const modelNameStyle = css({
  fontFamily: 'var(--font-sans)',
  fontWeight: 600,
  fontSize: 'var(--text-oai-web-body)',
  lineHeight: 'var(--text-oai-web-body--line-height)',
  letterSpacing: 'var(--text-oai-web-body--letter-spacing)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  maxWidth: 'min(320px, 55vw)',
})

export const headerActionsStyle = css({
  display: 'flex',
  alignItems: 'center',
  gap: '9px',
})

export const primaryPillStyle = css({
  appearance: 'none',
  border: 0,
  margin: 0,
  minHeight: '34px',
  padding: '7px 12px',
  borderRadius: '9999px',
  background: 'var(--color-oai-text-primary)',
  color: 'var(--color-oai-bg-primary)',
  font: 'inherit',
  fontSize: '14px',
  lineHeight: '20px',
  cursor: 'pointer',
  textDecoration: 'none',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  transition: 'opacity 150ms var(--ease-oai-enter), transform 120ms var(--ease-oai-enter)',
  '&:hover, &:focus-visible': { opacity: 0.88 },
  '&:focus-visible': { outline: '2px solid var(--color-oai-accent-blue)', outlineOffset: '2px' },
  '&:active': { transform: 'scale(0.98)' },
})

export const secondaryPillStyle = css({
  appearance: 'none',
  margin: 0,
  minHeight: '36px',
  padding: '8px 13px',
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
    'background-color 150ms var(--ease-oai-enter), transform 120ms var(--ease-oai-enter)',
  '&:hover, &:focus-visible': { background: 'var(--color-oai-bg-tertiary)' },
  '&:focus-visible': { outline: '2px solid var(--color-oai-accent-blue)', outlineOffset: '2px' },
  '&:active': { transform: 'scale(0.98)' },
})

export { chatScrollRegionStyle, chatColumnStyle, composerDockStyle, dockControlsStyle } from './composer-dock-styles.ts'

export const scrollFabStyle = css({
  backgroundColor: 'var(--chat-glass-fill, var(--color-oai-bg-primary))',
  color: 'var(--color-oai-text-primary)',
  boxShadow: 'var(--shadow-oai-01), var(--chat-glass-shadow, 0 0 transparent)',
  opacity: 0,
  transform: 'translateY(8px) scale(0.85)',
  pointerEvents: 'none',
  transition: 'background-color 150ms var(--ease-oai-enter)',
  // Visibility is CSS-driven (CV-4) so the fab stays clickable even when a
  // soft-nav re-render drops Framer's inline styles; animateScrollFab is a
  // spring enhancement on top.
  '&[data-visible="true"]': {
    opacity: 1,
    transform: 'none',
    pointerEvents: 'auto',
  },
  '@media (hover: hover)': {
    '&:hover': {
      backgroundColor: 'color-mix(in srgb, var(--color-oai-bg-tertiary) 35%, var(--chat-glass-fill, var(--color-oai-bg-tertiary)))',
    },
  },
})

export const generatingIndicatorStyle = css({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '5px',
  height: '28px',
  padding: '0 12px',
  borderRadius: '9999px',
  background: 'var(--color-oai-bg-primary)',
  border: '1px solid var(--color-oai-border-light)',
  boxShadow: '0 1px 8px rgba(0, 0, 0, 0.06)',
  opacity: 0,
  pointerEvents: 'none',
  visibility: 'hidden',
  '&[data-visible="true"]': {
    opacity: 1,
    visibility: 'visible',
  },
})

export const generatingDotStyle = css({
  width: '6px',
  height: '6px',
  borderRadius: '9999px',
  background: 'var(--color-oai-text-secondary)',
  opacity: 0.45,
  flexShrink: 0,
})

/** Empty-state hero stack inside the scroll region (composer lives in the dock). */
export const emptyStageStyle = css({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  width: '100%',
  gap: '24px',
  padding: 0,
})

/** Hidden when chat has messages — always in the DOM for hydration stability. */
export const emptyStageHiddenStyle = css({
  display: 'none',
})

/** Hidden when the thread is empty — always in the DOM for hydration stability. */
export const chatThreadHiddenStyle = css({
  display: 'none',
})

export const heroStyle = css({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  width: '100%',
  textAlign: 'center',
})

export const heroHeadingStyle = css({
  margin: 0,
  fontWeight: 400,
  fontSize: '28px',
  lineHeight: '34px',
  letterSpacing: '0.07px',
  textWrap: 'balance',
  color: 'var(--color-oai-text-primary)',
})

/** Authenticated chat thread — grows with content; parent region scrolls. */
export const chatThreadStyle = css({
  display: 'flex',
  flexDirection: 'column',
  '& > li + li': { marginBlockStart: 'var(--spacing-oai-12)' },
  '& > li:has(> .assistant-response-actions) + li:has([data-user-bubble], [aria-label="Attached files"])': { marginBlockStart: 0 },
  width: '100%',
  padding: '16px 0 24px',
})

export const scopePromptStyle = css({
  width: '100%',
  maxWidth: '420px',
  padding: '20px',
  borderRadius: '16px',
  border: '1px solid var(--color-oai-border-heavy)',
  background: 'var(--color-oai-bg-tertiary)',
  display: 'flex',
  flexDirection: 'column',
  gap: '12px',
})

export const scopePromptTitleStyle = css({
  margin: 0,
  fontWeight: 600,
  fontSize: '16px',
  lineHeight: '22px',
  color: 'var(--color-oai-text-primary)',
})

export const scopePromptBodyStyle = css({
  margin: 0,
  fontSize: '14px',
  lineHeight: '20px',
  color: 'var(--color-oai-text-tertiary)',
})

/**
 * Full-bleed scroller for AppShell content routes (same edge-scrollbar rule).
 * paddingTop clears the absolute glass header (52px) — same inset as chatScrollRegionStyle.
 */
export const mainContentWideStyle = css({
  display: 'flex',
  flexDirection: 'column',
  flex: '1 1 auto',
  minHeight: 0,
  width: '100%',
  overflowY: 'auto',
  padding: '52px 15px 32px',
})

export const contentPanelStyle = css({
  width: '100%',
  maxWidth: '960px',
  margin: '0 auto',
})

/** Profile view: fill scroller under glass inset and center children. */
export const contentPanelCenterStyle = css({
  flex: '1 1 auto',
  minHeight: 0,
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
  alignItems: 'center',
})

/** Authenticated header trailing pill (e.g. Profile Edit). */
export const headerTrailingPillStyle = css({
  appearance: 'none',
  margin: 0,
  minHeight: '36px',
  padding: '8px 12px',
  borderRadius: '9999px',
  border: '1px solid var(--color-oai-border-heavy)',
  background: 'var(--color-oai-bg-primary)',
  color: 'var(--color-oai-text-primary)',
  font: 'inherit',
  fontSize: '14px',
  fontWeight: 500,
  lineHeight: '20px',
  cursor: 'pointer',
  textDecoration: 'none',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px',
  transition: 'opacity 150ms var(--ease-oai-enter), transform 120ms var(--ease-oai-enter)',
  '&:hover, &:focus-visible': { opacity: 0.88 },
  '&:focus-visible': { outline: '2px solid var(--color-oai-accent-blue)', outlineOffset: '2px' },
  '&:active': { transform: 'scale(0.98)' },
})
