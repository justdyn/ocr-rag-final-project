import { css } from 'remix/component'

export const shellStyle = css({
  '& *, & *::before, & *::after': { boxSizing: 'border-box' },
  '& .sr-only': {
    position: 'absolute',
    width: '1px',
    height: '1px',
    padding: 0,
    margin: '-1px',
    overflow: 'hidden',
    clip: 'rect(0, 0, 0, 0)',
    whiteSpace: 'nowrap',
    border: 0,
  },
  display: 'flex',
  // Viewport-bound shell: the document never scrolls — the full-bleed chat
  // region and the sidebar's conversation list own their own overflow-y.
  height: '100dvh',
  overflow: 'hidden',
  width: '100%',
  background: 'var(--color-oai-bg-primary)',
  color: 'var(--color-oai-text-primary)',
  fontFamily: '"Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
  fontSize: '14px',
  lineHeight: '20px',
  WebkitFontSmoothing: 'antialiased',
  MozOsxFontSmoothing: 'grayscale',
})
