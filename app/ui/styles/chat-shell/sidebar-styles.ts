import { css } from 'remix/component'

import {
  NAV_DESKTOP_MIN_PX,
  NAV_DRAWER_MAX_PX,
  SIDEBAR_WIDTH_PX,
} from '../../../utils/chat-shell-sidebar.ts'

const labelTransition = 'opacity var(--motion-fast) var(--ease-out), transform var(--motion-fast) var(--ease-out), visibility 0ms'

export const sidebarTrackStyle = css({
  position: 'relative',
  flexShrink: 0,
  width: 'var(--sidebar-w, 260px)',
  '&:has(~ [data-chat-host][data-reviewer="split"])': { maxWidth: 'calc(100% - 936px)' },
  [`@media (min-width: ${NAV_DESKTOP_MIN_PX}px) and (prefers-reduced-motion: no-preference)`]: {
    ':root:not([data-sidebar-dragging]) &': {
      transition: 'width calc(var(--motion-base) + 20ms) var(--ease-out)',
      '&[data-open="false"]': { transitionDelay: 'var(--motion-fast)' },
    },
  },
  [`@media (max-width: ${NAV_DRAWER_MAX_PX}px)`]: {
    position: 'fixed',
    left: 0,
    top: 0,
    height: '100dvh',
    zIndex: 50,
    maxWidth: `${SIDEBAR_WIDTH_PX}px`,
    width: `${SIDEBAR_WIDTH_PX}px`,
    '@media (prefers-reduced-motion: no-preference)': { transition: 'visibility 0ms' },
    '&[data-drawer-open="false"]': {
      visibility: 'hidden',
      pointerEvents: 'none',
      '@media (prefers-reduced-motion: no-preference)': { transitionDelay: 'var(--motion-slow)' },
    },
  },
})

export const sidebarBackdropStyle = css({
  position: 'fixed',
  inset: 0,
  zIndex: 40,
  background: 'rgba(13, 13, 13, 0.24)',
  opacity: 0,
  pointerEvents: 'none',
  visibility: 'hidden',
  '@media (prefers-reduced-motion: no-preference)': {
    transition: 'opacity var(--motion-slow) var(--ease-out), visibility 0ms var(--motion-slow)',
    '&[data-open="true"]': { transitionDelay: '0ms' },
  },
  '&[data-open="true"]': {
    visibility: 'visible',
    opacity: 1,
    pointerEvents: 'auto',
  },
  [`@media (min-width: ${NAV_DESKTOP_MIN_PX}px)`]: { display: 'none' },
})

export const sidebarStyle = css({
  display: 'flex',
  flexDirection: 'column',
  flexShrink: 0,
  width: '100%',
  height: '100%',
  background: 'var(--color-oai-bg-primary)',
  borderInlineEnd: '1px solid var(--color-oai-border)',
  overflow: 'clip',
  transform: 'translateX(0)',
  opacity: 1,
  '& [data-editing] [data-sidebar-label]': { visibility: 'hidden' },
  [`@media (min-width: ${NAV_DESKTOP_MIN_PX}px)`]: {
    '& [data-sidebar-label]': {
      opacity: 1, visibility: 'visible', whiteSpace: 'nowrap',
      '@media (prefers-reduced-motion: no-preference)': {
        transition: labelTransition,
        // Visibility is not delayed, so a renamed row's label returns at once.
        transitionDelay: 'calc(var(--motion-base) + 20ms), calc(var(--motion-base) + 20ms), 0ms',
      },
    },
    '&[data-open="false"]': {
    '& [data-sidebar-label]': {
      opacity: 0, visibility: 'hidden', transform: 'translateX(-4px)',
      '@media (prefers-reduced-motion: no-preference)': {
        transitionDelay: '0ms, 0ms, var(--motion-fast)',
      },
    },
    '& [aria-controls="sidebar-account"]': {
      justifyContent: 'center',
      alignItems: 'center',
      gap: 0,
      padding: '2px',
    },
    '& [aria-controls="sidebar-account"] [data-sidebar-label]': {
      position: 'absolute',
      insetInlineStart: '48px',
    },
    '& [data-sidebar-nav]': {
      paddingLeft: '6px',
      paddingRight: '6px',
    },
    '& > [data-collapsed="false"]': {
      padding: '6px',
    },
  },
  },
  [`@media (max-width: ${NAV_DRAWER_MAX_PX}px)`]: {
    boxShadow: '4px 0 24px rgba(0, 0, 0, 0.08)',
    '@media (prefers-reduced-motion: no-preference)': {
      transition: 'transform var(--motion-slow) var(--ease-out), opacity var(--motion-slow) var(--ease-out)',
    },
    '&[data-drawer-open="false"]': {
      width: `${SIDEBAR_WIDTH_PX}px`,
      transform: `translateX(-${SIDEBAR_WIDTH_PX}px)`,
      opacity: 0,
    },
  },
})

export const sidebarHeaderStyle = css({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  height: '52px',
  padding: '8px',
  flexShrink: 0,
  '&[data-collapsed="true"]': {
    '& [data-sidebar-logo]': { position: 'absolute', visibility: 'hidden' },
    flexDirection: 'column',
    height: 'auto',
    minHeight: '52px',
    justifyContent: 'center',
    padding: '8px 6px',
  },
})

/**
 * Search + open/close cluster.
 * DOM order is always Toggle then Search (stable — no array swap).
 * Open: row-reverse → visual Search | Toggle. Collapsed: column → Toggle above Search.
 */
export const sidebarHeaderActionsStyle = css({
  display: 'flex',
  alignItems: 'center',
  gap: '2px',
  flexShrink: 0,
  flexDirection: 'row-reverse',
  '&[data-collapsed="true"]': {
    flexDirection: 'column',
    gap: '4px',
  },
  // Looks like Search beside it: 32px of fill inside a 44px target.
  [`@media (max-width: ${NAV_DRAWER_MAX_PX}px)`]: {
    '& > [aria-label="Close sidebar"]': {
      width: '44px',
      height: '44px',
      padding: '6px',
      backgroundClip: 'content-box',
      outlineOffset: '-4px',
      // The button's rounded-oai-md! utility outranks this layer, so change the value it reads: 8px inside the padding.
      '--radius-oai-md': '14px',
      position: 'relative',
      // Rounded corners take no taps; this square does.
      '&::after': { content: '""', position: 'absolute', inset: 0 },
      // Icon sizes itself in a later layer.
      '& > svg': { width: '20px !important', height: '20px !important' },
    },
  },
})

export const iconButtonStyle = css({
  appearance: 'none',
  border: 0,
  margin: 0,
  padding: 0,
  width: '36px',
  height: '36px',
  minWidth: '36px',
  minHeight: '36px',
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
})

export const sidebarNavStyle = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '1px',
  padding: '8px 6px 0',
})

/** Conversation list — the sidebar's internal scroller (header/footer/account stay pinned). */
export const sidebarConversationsStyle = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '1px',
  padding: '8px 6px 0',
  flex: '1 1 auto',
  minHeight: 0,
  overflowY: 'auto',
  '&[data-collapsed="true"]': { display: 'none' },
})

export const sidebarSpacerStyle = css({ flex: '1 1 auto', minHeight: '24px' })

export const sidebarFooterNavStyle = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '1px',
  padding: '12px 6px 6px',
  '&[data-collapsed="true"]': { display: 'none' },
})

export const sidebarItemStyle = css({
  display: 'flex',
  alignItems: 'center',
  gap: '6px',
  minHeight: '36px',
  padding: '7.5px 10px 8.5px',
  borderRadius: 'var(--radius-oai-md)',
  fontSize: 'var(--text-oai-web-body-sm)',
  lineHeight: 'var(--text-oai-web-body-sm--line-height)',
  color: 'var(--color-oai-text-primary)',
  textDecoration: 'none',
  '@media (hover: hover)': { '&:hover': { background: 'var(--color-oai-bg-tertiary)' } },
  '&[aria-current="page"], &:active': { background: 'var(--color-oai-bg-secondary)' },
  '&:focus-visible': { outline: '2px solid var(--color-oai-icon-blue)', outlineOffset: '-2px' },
})

export const sidebarItemLabelStyle = css({
  flex: '1 1 auto',
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
})

/** Inline rename input: covers the row; 9px padding + 1px border puts its text on the label's 10px. */
export const sidebarItemRenameInputStyle = css({
  width: '100%',
  height: '100%',
  margin: 0,
  padding: '6.5px 9px 7.5px',
  font: 'inherit',
  fontSize: 'var(--text-oai-web-body-sm)',
  lineHeight: 'var(--text-oai-web-body-sm--line-height)',
  color: 'var(--color-oai-text-primary)',
  border: '1px solid var(--color-oai-border-heavy)',
  borderRadius: 'var(--radius-oai-md)',
  outline: 'none',
  '&[data-counting]': { paddingInlineEnd: '64px' },
  '@media (max-width: 767px), (pointer: coarse)': { fontSize: '16px' },
  '&:focus-visible': { outline: '2px solid var(--color-oai-accent-blue)', outlineOffset: '2px' },
})

export const sidebarCtaStyle = css({
  marginTop: 'auto',
  padding: '21px 20px 20px',
  borderTop: '1px solid var(--color-oai-border-heavy)',
  display: 'flex',
  flexDirection: 'column',
  gap: '16px',
  '&[data-collapsed="true"]': { display: 'none' },
})

export const ctaTitleStyle = css({
  margin: 0,
  fontWeight: 700,
  fontSize: '14px',
  lineHeight: '20px',
  color: 'var(--color-oai-text-primary)',
})

export const ctaBodyStyle = css({
  margin: 0,
  fontSize: '14px',
  lineHeight: '20px',
  color: 'var(--color-oai-text-secondary)',
})

export const ctaButtonStyle = css({
  appearance: 'none',
  width: '100%',
  minHeight: '44px',
  padding: '12px 17px',
  borderRadius: '9999px',
  border: '1px solid var(--color-oai-border-heavy)',
  background: 'var(--color-oai-bg-primary)',
  color: 'var(--color-oai-text-primary)',
  font: 'inherit',
  fontSize: '14px',
  lineHeight: '20px',
  cursor: 'pointer',
  transition:
    'background-color 150ms var(--ease-oai-enter), border-color 150ms var(--ease-oai-enter), transform 120ms var(--ease-oai-enter)',
  '&:hover, &:focus-visible': { background: 'var(--color-oai-bg-tertiary)' },
  '&:focus-visible': { outline: '2px solid var(--color-oai-accent-blue)', outlineOffset: '2px' },
  '&:active': { transform: 'scale(0.98)' },
})

export const sidebarSectionLabelStyle = css({
  margin: '8px 10px 4px',
  fontSize: '12px',
  lineHeight: '16px',
  color: 'var(--color-oai-text-secondary)',
  '&[data-collapsed="true"]': { display: 'none' },
})

export const accountWrapStyle = css({
  position: 'relative',
  flexShrink: 0,
  padding: '8px 6px 10px',
  '&[data-collapsed="true"]': { display: 'none' },
})

export const accountAvatarStyle = css({
  flexShrink: 0,
  width: '32px',
  height: '32px',
  minWidth: '32px',
  minHeight: '32px',
  borderRadius: '9999px',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'var(--color-oai-text-primary)',
  color: 'var(--color-oai-bg-primary)',
  fontSize: '12px',
  fontWeight: 600,
  lineHeight: '16px',
  letterSpacing: '0.02em',
  objectFit: 'cover',
})

/* Settings Modal — §3.5 Account surfaces; grayscale shell skin; glass approx. */
