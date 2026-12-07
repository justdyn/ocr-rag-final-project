/**
 * Pure Markdown parse pipeline for chat assistant replies (mdast via
 * mdast-util-from-markdown + the GFM mdast extensions — the same layer
 * remark-parse/remark-gfm wrap, without the `unified` wrapper whose dep
 * `extend` is CommonJS and unsupported by the Remix 3 dev asset server).
 * Canonical content stays the raw Markdown string — this module only turns
 * it into an AST for app/ui/markdown-render.tsx. No ui/actions/server
 * imports (utils rule).
 */
import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { gfm } from 'micromark-extension-gfm'
import type { Root } from 'mdast'

export function parseMarkdown(content: string): Root {
  return fromMarkdown(content, {
    extensions: [gfm()],
    mdastExtensions: [gfmFromMarkdown()],
  })
}

const SAFE_URL_SCHEMES = new Set(['http:', 'https:', 'mailto:'])

/**
 * Scheme allowlist for model-authored links (trust boundary: LLM output).
 * Relative URLs and bare fragments pass; `javascript:`/`data:`/`vbscript:` fail.
 */
export function isSafeUrl(url: string): boolean {
  let trimmed = url.trim()
  if (!trimmed) return false
  let scheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.exec(trimmed)
  if (!scheme) return true
  return SAFE_URL_SCHEMES.has(scheme[0].toLowerCase())
}
