import { css } from 'remix/component'

/**
 * Chat thread turn styles — ChatGPT-style conversation layout on the §3.5
 * grayscale shell skin (user pill + flush assistant prose, no bordered cards).
 */

/** User turn row — right-aligns the pill inside the thread column. */
export const userRowStyle = css({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-end',
  gap: 'var(--spacing-oai-4)',
})

/** User pill — 24px radius reads as a pill single-line and stays calm multi-line. */
export const userPillStyle = css({
  maxWidth: '70%',
  padding: 'var(--spacing-oai-6) var(--spacing-oai-8)',
  borderRadius: 'var(--radius-oai-4xl)',
  background: 'var(--color-oai-bg-tertiary)',
  color: 'var(--color-oai-text-primary)',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
})

export const userTextStyle = css({
  margin: 0,
  fontSize: 'var(--text-oai-web-body)',
  lineHeight: 'var(--text-oai-web-body--line-height)',
  letterSpacing: 'var(--text-oai-web-body--letter-spacing)',
})

/** Assistant turn — full-width row; prose sits directly on the page background. */
export const assistantRowStyle = css({
  display: 'flex',
  flexDirection: 'column',
})

export const assistantProseStyle = css({
  // Markdown blocks own their spacing/whitespace (md* styles below); the
  // container only sets type color/size so user-content escaping stays safe.
  fontSize: 'var(--text-oai-web-body)',
  lineHeight: 'var(--text-oai-web-body--line-height)',
  letterSpacing: 'var(--text-oai-web-body--letter-spacing)',
  minHeight: 'var(--text-oai-web-body--line-height)',
  color: 'var(--color-oai-text-primary)',
})

/** Quiet streaming placeholder. */
export const assistantPendingStyle = css({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 'var(--spacing-oai-4)',
  color: 'var(--color-oai-text-secondary)',
  fontSize: 'var(--text-oai-web-body-sm)',
  lineHeight: 'var(--text-oai-web-body-sm--line-height)',
  letterSpacing: 'var(--text-oai-web-body-sm--letter-spacing)',
})

/** Attachment thumbs above the user pill (composer tile shape). */
export const userAttachmentRowStyle = css({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 'var(--spacing-oai-4)',
  width: 'min(100%, 24rem)',
  justifyContent: 'flex-end',
  margin: 0,
  padding: 0,
  listStyle: 'none',
})

export const messageThumbStyle = css({
  flexShrink: 0,
  width: '56px',
  height: '56px',
  borderRadius: '12px',
  overflow: 'hidden',
  background: 'var(--color-oai-bg-tertiary)',
  border: '1px solid var(--color-oai-border-heavy)',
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
  background: 'var(--color-oai-bg-primary)',
  color: 'var(--color-oai-text-primary)',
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
  color: 'var(--color-oai-text-secondary)',
})

export const messageMetaValueStyle = css({
  margin: 0,
  fontSize: '13px',
  lineHeight: '18px',
  color: 'var(--color-oai-text-primary)',
  overflowWrap: 'anywhere',
})

/** Extracted-text excerpt — pre-wrap, own scroll; subtree opts out of Lenis. */
export const messageMetaExcerptStyle = css({
  margin: 0,
  padding: '10px 12px',
  background: 'var(--color-oai-bg-tertiary)',
  borderRadius: '8px',
  border: '1px solid var(--color-oai-border-light)',
  fontFamily: 'inherit',
  fontSize: '12px',
  lineHeight: '18px',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  maxHeight: '200px',
  overflowY: 'auto',
  color: 'var(--color-oai-text-primary)',
})

/**
 * Markdown prose styles for assistant replies (markdown-render.tsx).
 * Blocks replace the old pre-wrap catch-all: paragraphs keep pre-wrap so
 * soft line breaks survive streaming, everything else is structured markup.
 */

export const mdParagraphStyle = css({
  margin: '0 0 var(--spacing-oai-6)',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
})

export const mdHeadingStyle = css({
  margin: 'var(--spacing-oai-12) 0 var(--spacing-oai-4)',
  fontSize: 'var(--text-oai-web-heading-2)',
  lineHeight: 'var(--text-oai-web-heading-2--line-height)',
  letterSpacing: 'var(--text-oai-web-heading-2--letter-spacing)',
  fontWeight: 600,
})

export const mdSubHeadingStyle = css({
  margin: 'var(--spacing-oai-8) 0 var(--spacing-oai-4)',
  fontSize: 'var(--text-oai-web-heading-3)',
  lineHeight: 'var(--text-oai-web-heading-3--line-height)',
  letterSpacing: 'var(--text-oai-web-heading-3--letter-spacing)',
  fontWeight: 600,
})

export const mdListStyle = css({
  margin: '0 0 var(--spacing-oai-6)',
  paddingInlineStart: '1.5em',
  listStyle: 'revert',
})

export const mdListItemStyle = css({
  '& + &': { marginBlockStart: 'var(--spacing-oai-4)' },
  '& > :last-child': { marginBlockEnd: 0 },
})

export const mdCodeBlockStyle = css({
  margin: '0 0 var(--spacing-oai-6)',
  padding: '12px 14px',
  background: 'var(--color-oai-bg-tertiary)',
  border: '1px solid var(--color-oai-border)',
  borderRadius: 'var(--radius-oai-xl)',
  overflowX: 'auto',
  fontFamily: 'ui-monospace, monospace',
  fontSize: '13px',
  lineHeight: '20px',
  whiteSpace: 'pre',
})

export const mdInlineCodeStyle = css({
  padding: '1px 5px',
  background: 'var(--color-oai-bg-tertiary)',
  borderRadius: '4px',
  fontFamily: 'ui-monospace, monospace',
  fontSize: '13px',
})

export const mdBlockquoteStyle = css({
  margin: '0 0 var(--spacing-oai-6)',
  padding: '2px 0 2px 12px',
  borderInlineStart: '2px solid var(--color-oai-border)',
  color: 'var(--color-oai-text-secondary)',
})

export const mdTableWrapStyle = css({
  margin: '0 0 var(--spacing-oai-6)',
  overflowX: 'auto',
})

export const mdTableStyle = css({
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: '14px',
  lineHeight: '20px',
})

export const mdThStyle = css({
  background: 'var(--color-oai-bg-tertiary)',
  border: '1px solid var(--color-oai-border)',
  padding: '6px 10px',
  textAlign: 'start',
  fontWeight: 600,
})

export const mdTdStyle = css({
  border: '1px solid var(--color-oai-border)',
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
  borderTop: '1px solid var(--color-oai-border)',
  margin: '16px 0',
})
