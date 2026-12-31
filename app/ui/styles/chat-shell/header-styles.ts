/** Header glass capsule: mobile sidebar toggle + page title. */
import { css } from 'remix/component'

import { NAV_DESKTOP_MIN_PX } from '../../../utils/chat-shell-sidebar.ts'
import { pressSpring } from '../../../utils/motion.ts'

/** Toggle + title share one flex row so the mobile open control never overlaps Remix. */
export const headerLeadingStyle = css({
  display: 'flex',
  alignItems: 'center',
  gap: '4px',
  minWidth: 0,
  flex: '1 1 auto',
  // One glass capsule. `.oai-glass` paints it; never fade this element, or the blur drops out.
  '&[data-glass="true"]': {
    position: 'relative',
    isolation: 'isolate',
    flex: '0 1 auto',
    gap: 0,
    height: '44px',
    borderRadius: '9999px',
    '& > *': { transition: 'opacity var(--motion-slow) var(--ease-out)' },
  },
  // Named children: a trailing `*` would restyle the whole main column on every drawer toggle.
  '[data-drawer-open="true"] ~ * &[data-glass="true"]': {
    '& > [data-glass-surface], & > [aria-label]': { opacity: 0 },
  },
  '@media (prefers-reduced-motion: reduce)': {
    '&[data-glass="true"] > *': { transition: 'none' },
  },
  [`@media (min-width: ${NAV_DESKTOP_MIN_PX}px)`]: {
    '&[data-glass="true"]:has(> [hidden])': { display: 'none' },
  },
})

/** Controls inside the capsule stay plain: no glass on glass. */
const insideCapsule = {
  background: 'transparent',
  '&:hover, &:focus-visible': { background: 'transparent' },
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
  '&:not([data-glass]):active': { transform: 'scale(0.96)' },
  '&[data-glass="true"]': { ...insideCapsule, width: '44px', height: '44px', borderRadius: '9999px' },
  '@media (prefers-reduced-motion: no-preference)': {
    '& > svg': { transition: pressSpring },
    '&[data-pressed="true"] > svg': { transform: 'scale(0.96)' },
  },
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
  '&[data-glass="true"]': {
    ...insideCapsule,
    paddingInline: '0 16px',
    [`@media (min-width: ${NAV_DESKTOP_MIN_PX}px)`]: { paddingInline: '16px' },
  },
  '&[hidden]': { display: 'none' },
  '&[title]': { minWidth: 0, cursor: 'inherit' },
  '&:is(button):focus-visible': { outline: '2px solid var(--color-oai-accent-blue)', outlineOffset: '2px' },
})

/** Trailing link: its own piece of glass, 36px with a 44px target on phones. */
export const headerTrailingGlassStyle = css({
  position: 'relative',
  isolation: 'isolate',
  '&, &:hover, &:active': { backgroundColor: 'transparent' },
  // The icon link is a grid, which would shrink the surface to its (empty) content.
  '& > [data-glass-surface]': { placeSelf: 'stretch' },
  '@media (max-width: 767px)': {
    '&::after': { content: '""', position: 'absolute', inset: '-4px' },
  },
  '@media (prefers-reduced-motion: no-preference)': {
    transition: pressSpring,
    '&[data-pressed="true"]': { transform: 'scale(0.96)' },
  },
})

/** Rim for the moving end while the surface is clipped; hidden at rest. */
export const headerCapStyle = css({
  position: 'absolute',
  insetBlock: 0,
  right: 0,
  width: '22px',
  borderRadius: '0 22px 22px 0',
  border: '1px solid var(--color-oai-glass-edge)',
  borderLeft: 0,
  opacity: 0,
})

/** Outgoing title during the crossfade; empty at rest. Sits in the surface so the capsule clips it. */
export const headerTitlePreviousStyle = css({
  position: 'absolute',
  // Centre the 26px line in the 44px capsule, over the title.
  top: '9px',
  left: '44px',
  [`@media (min-width: ${NAV_DESKTOP_MIN_PX}px)`]: { left: '16px' },
})
