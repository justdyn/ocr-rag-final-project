import { ref } from 'remix/component'
import { animate, prefersReducedMotion } from '../utils/motion.ts'
/**
 * mdast → Remix renderer for assistant replies (reusable message body).
 * Security posture: raw HTML (`html`, `definition`, `image`, footnote) nodes
 * are dropped — never injected — and link hrefs pass an http/mailto/relative
 * scheme allowlist. Citation markers [N] inside plain text (never inlineCode)
 * are delegated to `renderCitation`; the chat bubble maps them to
 * ChatCitationReveal with the structured `sources` event.
 * Not a clientEntry — stateless subtree of ChatMessageBubble's clientEntry.
 */
import type { Handle, RemixNode } from 'remix/component'
import type {
  PhrasingContent,
  RootContent,
  TableRow,
} from 'mdast'

import { segmentCitedContent } from '../utils/chat-citations.ts'
import {
  isSafeUrl,
  parseMarkdown,
} from '../utils/markdown-parse.ts'
import {
  mdBlockquoteStyle,
  mdCodeBlockStyle,
  mdHeadingStyle,
  mdHrStyle,
  mdInlineCodeStyle,
  mdLinkStyle,
  mdListStyle,
  mdListItemStyle,
  mdParagraphStyle,
  mdSubHeadingStyle,
  mdTableStyle,
  mdTableWrapStyle,
  mdTdStyle,
  mdThStyle,
} from './styles/chat-shell/message-styles.ts'

export type MarkdownRenderProps = {
  /** Canonical Markdown source (ChatMessage.content). */
  content: string
  /** Stable key base — the message localId, so chips survive token frames. */
  keyPrefix: string
  /** Citation sink; omitted → [N] renders as literal text. */
  renderCitation?: (id: number, key: string) => RemixNode
  streaming?: boolean
}

export function MarkdownRender(handle: Handle<MarkdownRenderProps>) {
  let previous: MarkdownRenderProps | undefined
  let rendered: RemixNode

  return () => {
    let props = handle.props
    if (previous?.content === props.content && previous.keyPrefix === props.keyPrefix &&
        previous.renderCitation === props.renderCitation && previous.streaming === props.streaming) return rendered
    previous = { ...props }
    let blocks = parseMarkdown(props.content).children
    let token = props.streaming ? <StreamingToken /> : null
    let inline = blocks.at(-1)?.type === 'paragraph'
    rendered = <>{renderBlocks(blocks, props.keyPrefix, props.renderCitation, inline ? token : null)}{inline ? null : token}</>
    return rendered
  }
}

function StreamingToken() {
  return () => <span data-streaming-token="" aria-hidden="true"
    className="ms-oai-2 inline-block size-oai-4 rounded-oai-full bg-oai-icon-primary align-middle"
    mix={ref((element, signal) => {
      if (prefersReducedMotion()) return
      let motion = animate(element, { opacity: [1, 0.42, 1] }, { duration: 0.9, ease: 'linear', repeat: 4 })
      function clear() {
        motion.cancel()
        element.style.removeProperty('opacity')
        signal.removeEventListener('abort', clear)
      }
      signal.addEventListener('abort', clear, { once: true })
      void motion.then(clear, () => {})
    })} />
}

type CitationSink = MarkdownRenderProps['renderCitation']

function renderText(
  value: string,
  keyBase: string,
  renderCitation?: CitationSink,
): RemixNode[] {
  return segmentCitedContent(value).map((segment, index) => {
    if (segment.type === 'text') {
      return <span key={`${keyBase}-t${index}`}>{segment.value}</span>
    }
    return renderCitation
      ? renderCitation(segment.id, `${keyBase}-c${index}-${segment.id}`)
      : (`[${segment.id}]` as RemixNode)
  })
}

function renderPhrasing(
  nodes: PhrasingContent[],
  keyBase: string,
  renderCitation?: CitationSink,
): RemixNode[] {
  return nodes.flatMap((node, index): RemixNode | RemixNode[] | null => {
    let key = `${keyBase}-${index}`
    switch (node.type) {
      case 'text':
        return renderText(node.value, key, renderCitation)
      case 'emphasis':
        return <em key={key}>{renderPhrasing(node.children, key, renderCitation)}</em>
      case 'strong':
        return <strong key={key}>{renderPhrasing(node.children, key, renderCitation)}</strong>
      case 'delete':
        return <s key={key}>{renderPhrasing(node.children, key, renderCitation)}</s>
      case 'inlineCode':
        return <code key={key} mix={mdInlineCodeStyle}>{node.value}</code>
      case 'link':
        // Unsafe scheme → degrade to its text content, never an anchor.
        return isSafeUrl(node.url) ? (
          <a key={key} href={node.url} mix={mdLinkStyle}>
            {renderPhrasing(node.children, key, renderCitation)}
          </a>
        ) : (
          renderPhrasing(node.children, key, renderCitation)
        )
      case 'break':
        return <br key={key} />
      default:
        // html, image, footnote/reference nodes are dropped (§9 security).
        return null
    }
  })
}

function renderRow(
  row: TableRow,
  cellTag: 'th' | 'td',
  keyBase: string,
  renderCitation?: CitationSink,
): RemixNode {
  let CellTag = cellTag
  let cellStyle = cellTag === 'th' ? mdThStyle : mdTdStyle
  return (
    <tr key={keyBase}>
      {row.children.map((cell, index) => (
        <CellTag key={`${keyBase}-d${index}`} mix={cellStyle}>
          {renderPhrasing(cell.children, `${keyBase}-d${index}`, renderCitation)}
        </CellTag>
      ))}
    </tr>
  )
}

function renderListItem(
  children: RootContent[],
  keyBase: string,
  renderCitation?: CitationSink,
): RemixNode {
  return <li key={keyBase} mix={mdListItemStyle}>{renderBlocks(children, keyBase, renderCitation)}</li>
}

function renderBlocks(
  nodes: RootContent[],
  keyBase: string,
  renderCitation?: CitationSink,
  trailing: RemixNode = null,
): RemixNode[] {
  return nodes.flatMap((node, index): RemixNode | null => {
    let key = `${keyBase}-b${node.position?.start.offset ?? index}`
    switch (node.type) {
      case 'paragraph':
        return <p key={key} mix={mdParagraphStyle}>{renderPhrasing(node.children, key, renderCitation)}{index === nodes.length - 1 ? trailing : null}</p>
      case 'heading': {
        let Tag = `h${node.depth}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'
        let style = node.depth <= 2 ? mdHeadingStyle : mdSubHeadingStyle
        return <Tag key={key} mix={style}>{renderPhrasing(node.children, key, renderCitation)}</Tag>
      }
      case 'list': {
        let Tag = node.ordered ? ('ol' as const) : ('ul' as const)
        return (
          <Tag key={key} mix={mdListStyle} start={node.ordered ? node.start ?? undefined : undefined}>
            {node.children.map((item, itemIndex) =>
              renderListItem(item.children, `${key}-i${itemIndex}`, renderCitation),
            )}
          </Tag>
        )
      }
      case 'blockquote':
        return <blockquote key={key} mix={mdBlockquoteStyle}>{renderBlocks(node.children, key, renderCitation)}</blockquote>
      case 'code':
        return (
          <pre key={key} mix={mdCodeBlockStyle} tabindex={0} aria-label={node.lang ? `${node.lang} code` : 'Code block'}>
            <code>{node.value}</code>
          </pre>
        )
      case 'table': {
        let [head, ...body] = node.children
        return (
          <div key={key} mix={mdTableWrapStyle} tabindex={0} role="region" aria-label="Response table">
            <table mix={mdTableStyle}>
              {head ? <thead>{renderRow(head, 'th', `${key}-h`, renderCitation)}</thead> : null}
              {body.length ? (
                <tbody>
                  {body.map((row, rowIndex) =>
                    renderRow(row, 'td', `${key}-r${rowIndex}`, renderCitation),
                  )}
                </tbody>
              ) : null}
            </table>
          </div>
        )
      }
      case 'thematicBreak':
        return <hr key={key} mix={mdHrStyle} />
      default:
        // html, definition, image, footnoteDefinition are dropped (§9 security).
        return null
    }
  })
}
