import { css } from 'remix/component'

/**
 * Chat thread turn styles — ChatGPT-style conversation layout on the §3.5
 * grayscale shell skin (user pill + flush assistant prose, no bordered cards).
 */

/** User turn row — right-aligns the pill inside the thread column. */
export const userRowStyle = css({
  display: 'flex',
  justifyContent: 'flex-end',
})

/** User pill — 24px radius reads as a pill single-line and stays calm multi-line. */
export const userPillStyle = css({
  maxWidth: '80%',
  padding: '10px 16px',
  borderRadius: '24px',
  background: 'var(--home-surface)',
  color: 'var(--home-fg)',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
})

export const userTextStyle = css({
  margin: 0,
  fontSize: '15px',
  lineHeight: '24px',
})

/** Assistant turn — full-width row; prose sits directly on the page background. */
export const assistantRowStyle = css({
  display: 'flex',
  flexDirection: 'column',
})

export const assistantProseStyle = css({
  // Markdown blocks own their spacing/whitespace (md* styles below); the
  // container only sets type color/size so user-content escaping stays safe.
  fontSize: '1rem',
  lineHeight: 1.6,
  minHeight: '1.6em',
  color: 'var(--home-fg)',
})

/** Quiet streaming placeholder. */
export const assistantPendingStyle = css({
  color: 'var(--home-subtle)',
})

/** Attachment thumbs inside the user pill, above the text (composer tile shape). */
export const userAttachmentRowStyle = css({
  display: 'flex',
  flexWrap: 'wrap',
  gap: '8px',
  margin: '0 0 8px',
  padding: 0,
  listStyle: 'none',
})

export const messageThumbStyle = css({
  flexShrink: 0,
  width: '56px',
  height: '56px',
  borderRadius: '12px',
  overflow: 'hidden',
  background: 'var(--home-surface)',
  border: '1px solid var(--home-border-strong)',
})

/** Non-image attachment detail card inside the popover panel (body child). */
export const messageMetaCardStyle = css({
  width: '100%',
  height: '100%',
  boxSizing: 'border-box',
  overflowY: 'auto',
  padding: '18px 20px',
  display: 'flex',
  flexDirection: 'column',
  gap: '16px',
  background: 'var(--home-bg)',
  color: 'var(--home-fg)',
})

export const messageMetaRowsStyle = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '10px',
  margin: 0,
  padding: 0,
})

export const messageMetaRowStyle = css({
  display: 'flex',
  alignItems: 'baseline',
  gap: '8px',
  margin: 0,
})

export const messageMetaLabelStyle = css({
  flexShrink: 0,
  width: '120px',
  margin: 0,
  fontSize: '12px',
  lineHeight: '18px',
  color: 'var(--home-muted)',
})

export const messageMetaValueStyle = css({
  margin: 0,
  fontSize: '13px',
  lineHeight: '18px',
  color: 'var(--home-fg)',
  overflowWrap: 'anywhere',
})

/** Extracted-text excerpt — pre-wrap, own scroll; subtree opts out of Lenis. */
export const messageMetaExcerptStyle = css({
  margin: 0,
  padding: '10px 12px',
  background: 'var(--home-surface)',
  borderRadius: '8px',
  border: '1px solid var(--home-border)',
  fontFamily: 'inherit',
  fontSize: '12px',
  lineHeight: '18px',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  maxHeight: '200px',
  overflowY: 'auto',
  color: 'var(--home-fg)',
})

/**
 * Markdown prose styles for assistant replies (markdown-render.tsx).
 * Blocks replace the old pre-wrap catch-all: paragraphs keep pre-wrap so
 * soft line breaks survive streaming, everything else is structured markup.
 */

export const mdParagraphStyle = css({
  margin: '0 0 0.85em',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
})

export const mdHeadingStyle = css({
  margin: '20px 0 8px',
  fontSize: '1.2em',
  lineHeight: 1.3,
  fontWeight: 650,
})

export const mdSubHeadingStyle = css({
  margin: '16px 0 6px',
  fontSize: '1.05em',
  lineHeight: 1.35,
  fontWeight: 650,
})

export const mdListStyle = css({
  margin: '0 0 0.85em',
  paddingInlineStart: '1.5em',
  listStyle: 'revert',
})

export const mdListItemStyle = css({
  marginBlock: '0.2em',
  '& > :last-child': { marginBlockEnd: 0 },
})

export const mdCodeBlockStyle = css({
  margin: '0 0 0.85em',
  padding: '12px 14px',
  background: 'var(--home-surface)',
  border: '1px solid var(--home-border)',
  borderRadius: '8px',
  overflowX: 'auto',
  fontFamily: 'ui-monospace, monospace',
  fontSize: '13px',
  lineHeight: '20px',
  whiteSpace: 'pre',
})

export const mdInlineCodeStyle = css({
  padding: '1px 5px',
  background: 'var(--home-surface)',
  borderRadius: '4px',
  fontFamily: 'ui-monospace, monospace',
  fontSize: '13px',
})

export const mdBlockquoteStyle = css({
  margin: '0 0 0.85em',
  padding: '2px 0 2px 12px',
  borderInlineStart: '2px solid var(--home-border-strong)',
  color: 'var(--home-subtle)',
})

export const mdTableWrapStyle = css({
  margin: '0 0 0.85em',
  overflowX: 'auto',
})

export const mdTableStyle = css({
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: '14px',
  lineHeight: '20px',
})

export const mdThStyle = css({
  background: 'var(--home-surface)',
  border: '1px solid var(--home-border-strong)',
  padding: '6px 10px',
  textAlign: 'start',
  fontWeight: 600,
})

export const mdTdStyle = css({
  border: '1px solid var(--home-border)',
  padding: '6px 10px',
  textAlign: 'start',
})

export const mdLinkStyle = css({
  color: 'inherit',
  textDecoration: 'underline',
  textUnderlineOffset: '0.15em',
})

export const mdHrStyle = css({
  border: 'none',
  borderTop: '1px solid var(--home-border)',
  margin: '16px 0',
})
