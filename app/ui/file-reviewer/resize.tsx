import { on, ref, type Handle } from 'remix/component'
import { clampReviewerWidth, reviewerCookie, reviewerMax, reviewerMin } from '../../utils/reviewer-width.ts'

export function ReviewerResize(handle: Handle) {
  let host: HTMLElement | null = null
  let panel: HTMLElement | null = null
  let width = reviewerMin
  let max = reviewerMin
  let frame = 0
  let drag: { id: number; x: number; width: number; next: number } | null = null

  function measure() {
    if (!host || !panel) return
    max = reviewerMax(host.clientWidth)
    width = clampReviewerWidth(panel.offsetWidth, host.clientWidth)
    handle.update()
  }
  function apply(next: number, persist = false) {
    if (!host) return
    max = reviewerMax(host.clientWidth)
    width = clampReviewerWidth(next, host.clientWidth)
    host.style.setProperty('--reviewer-width', `${width}px`)
    if (persist) document.cookie = `${reviewerCookie}=${width}; Path=/; SameSite=Lax; Max-Age=31536000`
    handle.update()
  }
  function finish(event: PointerEvent, commit: boolean) {
    if (!drag || drag.id !== event.pointerId) return
    const previous = drag
    drag = null
    cancelAnimationFrame(frame)
    frame = 0
    host?.removeAttribute('data-reviewer-resizing')
    apply(commit ? previous.width + previous.x - event.clientX : previous.width, commit)
  }
  return () => <div role="separator" tabIndex={0} aria-orientation="vertical" aria-label="Resize preview"
    aria-valuemin={reviewerMin} aria-valuemax={max} aria-valuenow={width}
    className="absolute inset-y-0 -left-1.5 z-30 w-3 touch-none cursor-col-resize outline-none before:absolute before:inset-y-0 before:left-1/2 before:w-px before:bg-transparent hover:before:bg-oai-border-heavy focus-visible:before:bg-oai-accent-blue"
    mix={[ref((node, signal) => {
      panel = node.parentElement
      host = panel?.parentElement ?? null
      if (!host || typeof ResizeObserver === 'undefined') return
      const observer = new ResizeObserver(measure)
      observer.observe(host)
      if (panel) observer.observe(panel)
      signal.addEventListener('abort', () => {
        observer.disconnect()
        cancelAnimationFrame(frame)
        frame = 0
        drag = null
        host?.removeAttribute('data-reviewer-resizing')
      }, { once: true })
    }), on('pointerdown', event => {
      if (event.button !== 0 || drag || !panel) return
      const start = panel.offsetWidth
      drag = { id: event.pointerId, x: event.clientX, width: start, next: start }
      event.currentTarget.setPointerCapture(event.pointerId)
      host?.setAttribute('data-reviewer-resizing', '')
    }), on('pointermove', event => {
      if (!drag || drag.id !== event.pointerId) return
      drag.next = drag.width + drag.x - event.clientX
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0
        if (drag) apply(drag.next)
      })
    }), on('pointerup', event => finish(event, true)),
    on('pointercancel', event => finish(event, false)),
    on('lostpointercapture', event => finish(event, false)),
    on('dblclick', () => {
      host?.style.removeProperty('--reviewer-width')
      document.cookie = `${reviewerCookie}=; Path=/; SameSite=Lax; Max-Age=0`
      measure()
    }), on('keydown', event => {
      const step = event.shiftKey ? 64 : 16
      const current = panel?.offsetWidth ?? width
      const upper = host ? reviewerMax(host.clientWidth) : max
      const next = { ArrowLeft: current + step, ArrowRight: current - step, Home: reviewerMin, End: upper }[event.key as 'ArrowLeft' | 'ArrowRight' | 'Home' | 'End']
      if (next === undefined) return
      event.preventDefault()
      apply(next, true)
    })]} />
}
