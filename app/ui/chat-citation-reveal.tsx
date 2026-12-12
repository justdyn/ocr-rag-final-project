/**
 * Citation chip + expandCollapse source reveal (styleguide §5.2 expandCollapse reuse).
 */
import { on, ref, type Handle } from 'remix/component'

import type { ChatSource } from '../utils/chat-types.ts'
import { citationFileLabel } from '../utils/chat-citations.ts'
import { animateExpandCollapse } from '../utils/motion.ts'

export type ChatCitationRevealProps = {
  citationId: number
  source: ChatSource | undefined
  showFilename?: boolean
}

export function ChatCitationReveal(handle: Handle<ChatCitationRevealProps>) {
  let open = false
  let panelEl: HTMLElement | null = null

  function setOpen(next: boolean) {
    open = next
    handle.update()
    handle.queueTask(() => {
      if (panelEl) animateExpandCollapse(panelEl, next)
    })
  }

  return () => {
    let { citationId, source, showFilename } = handle.props
    let label = `[${citationId}]`
    let fileLabel = source ? citationFileLabel(source) : null

    return (
      <span className="inline-flex max-w-full flex-col align-baseline">
        <button
          type="button"
          className="mx-0.5 min-h-6 max-w-full self-start truncate rounded-oai-full bg-oai-bg-tertiary px-oai-4 py-oai-1 text-oai-web-body-sm text-oai-text-secondary hover:bg-oai-bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oai-text-primary"
          aria-expanded={open}
          title={
            source
              ? `Source ${citationId}: ${fileLabel}`
              : `Unknown source ${citationId}`
          }
          mix={on('click', () => {
            setOpen(!open)
          })}
        >
          {showFilename && fileLabel ? `${label} ${fileLabel}` : label}
        </button>
        <span
          mix={ref((node) => {
            panelEl = node as HTMLElement
            if (!open) {
              panelEl.hidden = true
              panelEl.style.opacity = '0'
            }
          })}
          className="my-2 block w-full max-w-prose rounded-oai-xl border border-oai-border bg-oai-bg-tertiary p-oai-6 text-start"
          hidden
          role="region"
          aria-label={`Citation ${citationId} details`}
        >
          {source ? (
            <>
              <p className="mb-2 text-oai-web-caption text-oai-text-secondary">
                {fileLabel}
                {source.extraction_method
                  ? ` · ${source.extraction_method}`
                  : ''}
                {typeof source.rrf_score === 'number'
                  ? ` · RRF ${source.rrf_score.toFixed(3)}`
                  : ''}
              </p>
              <p className="whitespace-pre-wrap text-oai-web-body-sm text-oai-text-primary">{source.text}</p>
            </>
          ) : (
            <p className="text-oai-web-body-sm text-oai-text-secondary">
              No structured source for {label}. Citations come from the SSE{' '}
              <code className="text-xs">sources</code> event, not from model text alone.
            </p>
          )}
        </span>
      </span>
    )
  }
}
