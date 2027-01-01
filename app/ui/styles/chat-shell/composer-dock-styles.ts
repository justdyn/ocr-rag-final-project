import { css } from 'remix/component'

const mobile = '@media (max-width: 767px)'

/** Full-height native scrollport shared by the thread and composer. */
export const chatScrollRegionStyle = css({
  display: 'flex',
  flexDirection: 'column',
  flex: '1 1 auto',
  minHeight: 0,
  width: '100%',
  overflowY: 'auto',
  // The floating card and phone sheet sit over other scrollers: an edge swipe must not chain to
  // them or to the page (pull-to-refresh on phones).
  overscrollBehavior: 'contain',
  paddingTop: '52px',
  marginTop: 'var(--reviewer-chat-scroll-top, 0px)',
  '&:focus-visible': { outline: '2px solid var(--color-oai-accent-blue)', outlineOffset: '-2px' },
  '&[data-empty="false"]': {
    rowGap: '24px',
    '& > :first-child': { flex: '1 0 auto' },
  },
  '&[data-empty="true"]': {
    paddingTop: 0,
    paddingBottom: '10vh',
    justifyContent: 'safe center',
    [mobile]: { paddingTop: '52px', paddingBottom: 0, justifyContent: 'flex-start' },
  },
  '&[data-empty="true"] > :first-child': {
    flexShrink: 0,
    [mobile]: {
      flex: '1 0 auto',
      display: 'grid',
      alignContent: 'center',
    },
  },
})

/** Centered message / composer column inside the full-bleed scroller or dock. */
export const chatColumnStyle = css({
  maxWidth: '768px',
  width: 'calc(100% - 30px)',
  margin: '0 auto',
})

/**
 * Composer + controls + legal footer — always mounted.
 * Empty: in flow, centered by the scroll region.
 * In-thread: sticky inside the scrollport so its native scrollbar stays full-height.
 */
export const composerDockStyle = css({
  flexShrink: 0,
  width: '100%',
  '--dock-inset': '20px',
  padding: '0 0 var(--dock-inset)',
  zIndex: 3,
  '&[data-empty="false"]': {
    position: 'sticky',
    bottom: 0,
    '&::before': {
      content: '""',
      position: 'absolute',
      insetBlock: '-24px 0',
      insetInline: 0,
      // 15px past the column each side, so the feathered edges never uncover text.
      maxWidth: '798px',
      marginInline: 'auto',
      zIndex: -1,
      background: [
        'radial-gradient(ellipse at 50% 65%, rgb(219 229 243 / calc(.12 + var(--chat-dock-depth, 0) * .12)), transparent 60%)',
        'linear-gradient(to bottom, transparent, rgb(255 255 255 / .12) 24px, rgb(255 255 255 / .5) 64px calc(100% - var(--dock-inset) - 12px), var(--color-oai-bg-primary) calc(100% - var(--dock-inset)))',
      ].join(', '),
      maskImage: 'linear-gradient(to right, transparent, black 15px, black calc(100% - 15px), transparent)',
      pointerEvents: 'none',
    },
  },
  '&[data-empty="true"]': {
    marginTop: '40px',
    [mobile]: { marginTop: 0, position: 'sticky', bottom: 0 },
  },
  [mobile]: {
    '--dock-inset': 'max(12px, env(safe-area-inset-bottom))',
    translate: '0 calc(-1 * var(--composer-keyboard-offset, 0px))',
    // Keep keyboard focus visible above the mobile sidebar's z-index of 50.
    '&:focus-within': { zIndex: 51 },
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

