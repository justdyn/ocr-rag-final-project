import { css } from 'remix/component'

import { SIDEBAR_DESKTOP_MIN_PX } from '../../../utils/chat-shell-sidebar.ts'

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
  // Picker open: header stacks above the dock (dock is z-index 3) and
  // the composer is hidden so soft-keyboard search cannot collide with the list.
  '&[data-model-picker-open="true"] > header': {
    zIndex: 5,
  },
  '&[data-model-picker-open="true"] [data-composer-dock]': {
    visibility: 'hidden',
    pointerEvents: 'none',
  },
})

export const mainHeaderStyle = css({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  height: '52px',
  padding: '8px 15px',
  flexShrink: 0,
  zIndex: 2,
  background: 'var(--home-bg)',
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
 * opaque --home-bg fill, no hairline/ring/highlight/shadow. Hover and focus
 * are pinned to the same fill so the chip never flips material over the
 * transparent overlay bar; the base flat hover still serves non-glass chips.
 */
const glassChipSolid = {
  background: 'var(--home-bg)',
  boxShadow: 'none',
  '&:hover, &:focus-visible': { background: 'var(--home-bg)' },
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
  color: 'var(--home-fg)',
  cursor: 'pointer',
  transition: 'background-color 150ms var(--home-ease-out), transform 120ms var(--home-ease-out)',
  '&:hover, &:focus-visible': { background: 'var(--home-surface)', outline: 'none' },
  '&:active': { transform: 'scale(0.96)' },
  '&[data-glass="true"]': glassChipSolid,
  [`@media (min-width: ${SIDEBAR_DESKTOP_MIN_PX}px)`]: { display: 'none' },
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
  color: 'var(--home-fg)',
  cursor: 'pointer',
  font: 'inherit',
  transition: 'background-color 150ms var(--home-ease-out)',
  '&:hover, &:focus-visible': { background: 'var(--home-surface)', outline: 'none' },
  '&[data-glass="true"]': glassChipSolid,
})

export const modelSelectorWrapStyle = css({
  position: 'relative',
  display: 'inline-flex',
  alignItems: 'center',
  maxWidth: 'min(420px, 70vw)',
})

export const modelDropdownStyle = css({
  position: 'absolute',
  top: 'calc(100% + 6px)',
  left: 0,
  zIndex: 40,
  width: 'min(360px, 86vw)',
  padding: '8px',
  borderRadius: '12px',
  border: '1px solid var(--home-border)',
  background: 'var(--home-bg)',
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
  border: '1px solid var(--home-border)',
  borderRadius: '8px',
  padding: '8px 10px',
  background: 'var(--home-bg)',
  color: 'var(--home-fg)',
  font: 'inherit',
  fontSize: '14px',
  lineHeight: '20px',
  '&:focus-visible': { outline: '2px solid var(--home-fg)', outlineOffset: '1px' },
})

export const modelListStyle = css({
  // Cap at 280px on desktop; on short / keyboard-shrunk viewports fit under the
  // header (52) + gaps/search chrome (~144) so the list stays usable.
  maxHeight: 'min(280px, calc(100dvh - 52px - 144px))',
  overflowY: 'auto',
  display: 'flex',
  flexDirection: 'column',
  gap: '2px',
  '& [data-status]': {
    padding: '10px 8px',
    fontSize: '13px',
    color: 'var(--home-muted)',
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
  color: 'var(--home-fg)',
  cursor: 'pointer',
  font: 'inherit',
  '&:hover, &:focus-visible': {
    background: 'var(--home-surface)',
    outline: 'none',
  },
  '&[data-selected="true"]': {
    background: 'var(--home-surface)',
  },
  '& > span:last-child': {
    fontSize: '12px',
    lineHeight: '16px',
    color: 'var(--home-muted)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
})

export const modelNameStyle = css({
  fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif',
  fontWeight: 600,
  fontSize: '18px',
  lineHeight: '28px',
  letterSpacing: '-0.27px',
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
  background: 'var(--home-fg)',
  color: 'var(--home-bg)',
  font: 'inherit',
  fontSize: '14px',
  lineHeight: '20px',
  cursor: 'pointer',
  textDecoration: 'none',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  transition: 'opacity 150ms var(--home-ease-out), transform 120ms var(--home-ease-out)',
  '&:hover, &:focus-visible': { opacity: 0.88, outline: 'none' },
  '&:active': { transform: 'scale(0.98)' },
})

export const secondaryPillStyle = css({
  appearance: 'none',
  margin: 0,
  minHeight: '36px',
  padding: '8px 13px',
  borderRadius: '9999px',
  border: '1px solid var(--home-border-strong)',
  background: 'var(--home-bg)',
  color: 'var(--home-fg)',
  font: 'inherit',
  fontSize: '14px',
  lineHeight: '20px',
  cursor: 'pointer',
  textDecoration: 'none',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  transition:
    'background-color 150ms var(--home-ease-out), transform 120ms var(--home-ease-out)',
  '&:hover, &:focus-visible': { background: 'var(--home-surface)', outline: 'none' },
  '&:active': { transform: 'scale(0.98)' },
})

export const mainContentStyle = css({
  display: 'flex',
  flexDirection: 'column',
  flex: '1 1 auto',
  minHeight: 0,
  width: '100%',
  maxWidth: '768px',
  margin: '0 auto',
  padding: '0 15px',
})

/** Full-height native scrollport shared by the thread and composer. */
export const chatScrollRegionStyle = css({
  display: 'flex',
  flexDirection: 'column',
  flex: '1 1 auto',
  minHeight: 0,
  width: '100%',
  overflowY: 'auto',
  paddingTop: '52px',
  '&[data-empty="false"]': {
    rowGap: '24px',
    '& > :first-child': { flex: '1 0 auto' },
  },
  '&[data-empty="true"] > :first-child': {
    flexShrink: 0,
    marginTop: 'auto',
  },
})

/** Centered message / composer column inside the full-bleed scroller or dock. */
export const chatColumnStyle = css({
  width: '100%',
  maxWidth: '768px',
  margin: '0 auto',
  padding: '0 15px',
})

/**
 * Composer + controls + legal footer — always mounted.
 * Empty: in-flow with bottom auto-margin (pairs with region top auto-margin).
 * In-thread: sticky inside the scrollport so its native scrollbar stays full-height.
 */
export const composerDockStyle = css({
  flexShrink: 0,
  width: '100%',
  // 20px bottom inset keeps the composer off the viewport edge (was 8px).
  padding: '0 0 20px',
  zIndex: 3,
  '&[data-empty="false"]': {
    position: 'sticky',
    bottom: 0,
    '&::before': {
      content: '""',
      position: 'absolute',
      insetBlock: '-24px 0',
      insetInline: 0,
      maxWidth: '768px',
      marginInline: 'auto',
      zIndex: -1,
      background: [
        'radial-gradient(ellipse at 50% 65%, rgb(219 229 243 / calc(.12 + var(--chat-dock-depth, 0) * .12)), transparent 60%)',
        'linear-gradient(to bottom, transparent, rgb(255 255 255 / .12) 24px, rgb(255 255 255 / .86) 64px, var(--home-bg))',
      ].join(', '),
      maskImage: 'linear-gradient(to right, transparent, black 15px, black calc(100% - 15px), transparent)',
      pointerEvents: 'none',
    },
  },
  '&[data-empty="true"]': {
    marginBottom: 'auto',
  },
})

/** Stack for ↓ fab + generating dots above the composer pill. */
export const dockControlsStyle = css({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: '8px',
  width: '100%',
  marginBottom: '8px',
  minHeight: '36px',
  '&[data-empty="true"]': {
    display: 'none',
  },
})

export const scrollFabStyle = css({
  appearance: 'none',
  border: '1px solid rgba(0, 0, 0, 0.1)',
  margin: 0,
  width: '36px',
  height: '36px',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: '9999px',
  backgroundColor: 'var(--chat-glass-fill, var(--home-bg))',
  color: 'var(--home-fg)',
  cursor: 'pointer',
  boxShadow: '0 2px 12px rgba(0, 0, 0, 0.08), var(--chat-glass-shadow, 0 0 transparent)',
  opacity: 0,
  transform: 'translateY(8px) scale(0.85)',
  pointerEvents: 'none',
  transition: 'background-color 150ms var(--home-ease-out)',
  // Visibility is CSS-driven (CV-4) so the fab stays clickable even when a
  // soft-nav re-render drops Framer's inline styles; animateScrollFab is a
  // spring enhancement on top.
  '&[data-visible="true"]': {
    opacity: 1,
    transform: 'none',
    pointerEvents: 'auto',
  },
  '&:hover': {
    backgroundColor: 'color-mix(in srgb, var(--home-surface) 35%, var(--chat-glass-fill, var(--home-surface)))',
  },
  '&:focus-visible': { outline: '2px solid var(--home-fg)', outlineOffset: '2px' },
  '&:active': { transform: 'scale(0.96)' },
})

export const generatingIndicatorStyle = css({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '5px',
  height: '28px',
  padding: '0 12px',
  borderRadius: '9999px',
  background: 'var(--home-bg)',
  border: '1px solid var(--home-border)',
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
  background: 'var(--home-subtle)',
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
  padding: '24px 0',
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
  padding: '4px',
  fontWeight: 400,
  fontSize: '24px',
  lineHeight: '28px',
  letterSpacing: '0.07px',
  color: 'var(--home-fg)',
})

/** Authenticated chat thread — grows with content; parent region scrolls. */
export const chatThreadStyle = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '24px',
  width: '100%',
  padding: '16px 0 24px',
})

export const scopePromptStyle = css({
  width: '100%',
  maxWidth: '420px',
  padding: '20px',
  borderRadius: '16px',
  border: '1px solid var(--home-border-strong)',
  background: 'var(--home-surface)',
  display: 'flex',
  flexDirection: 'column',
  gap: '12px',
})

export const scopePromptTitleStyle = css({
  margin: 0,
  fontWeight: 600,
  fontSize: '16px',
  lineHeight: '22px',
  color: 'var(--home-fg)',
})

export const scopePromptBodyStyle = css({
  margin: 0,
  fontSize: '14px',
  lineHeight: '20px',
  color: 'var(--home-muted)',
})

export const shellAlertStyle = css({
  width: '100%',
  padding: '10px 12px',
  borderRadius: '10px',
  border: '1px solid var(--home-border-strong)',
  background: 'var(--home-surface)',
  color: 'var(--home-fg)',
  fontSize: '14px',
  lineHeight: '20px',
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
  border: '1px solid var(--home-border-strong)',
  background: 'var(--home-bg)',
  color: 'var(--home-fg)',
  font: 'inherit',
  fontSize: '14px',
  fontWeight: 500,
  lineHeight: '20px',
  cursor: 'pointer',
  textDecoration: 'none',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px',
  transition: 'opacity 150ms var(--home-ease-out), transform 120ms var(--home-ease-out)',
  '&:hover, &:focus-visible': { opacity: 0.88, outline: 'none' },
  '&:focus-visible': { outline: '2px solid var(--home-fg)', outlineOffset: '2px' },
  '&:active': { transform: 'scale(0.98)' },
})
