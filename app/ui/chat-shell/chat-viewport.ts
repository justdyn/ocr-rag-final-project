import type { ViewportResize } from '../../utils/chat-scroll.ts'

/**
 * Reports size changes of the chat scroll region and its message column, which move the bottom
 * without a scroll event. Starting sizes are recorded here, so the observer's own first callback
 * is not mistaken for a change.
 */
export function observeChatViewport(
  region: HTMLElement,
  content: HTMLElement,
  onResize: (change: ViewportResize) => void,
  signal: AbortSignal,
): void {
  if (typeof ResizeObserver === 'undefined' || signal.aborted) return
  let prevClientHeight = region.clientHeight
  let prevContentHeight = content.offsetHeight
  let observer = new ResizeObserver(() => {
    let clientHeight = region.clientHeight
    let contentHeight = content.offsetHeight
    let change = { clientHeight, prevClientHeight, contentGrew: contentHeight > prevContentHeight }
    prevClientHeight = clientHeight
    prevContentHeight = contentHeight
    onResize(change)
  })
  observer.observe(region)
  observer.observe(content)
  signal.addEventListener('abort', () => observer.disconnect(), { once: true })
}
