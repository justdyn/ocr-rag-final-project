import Lenis from 'lenis'

import { prefersReducedMotion, registerSmoothScroller } from '../../utils/motion.ts'

/**
 * Wheel and trackpad smoothing for the chat thread scroller (split column, floating card, phone sheet).
 *
 * - `naiveDimensions`: the thread grows on every SSE frame. Lenis' default limit comes from a
 *   ResizeObserver debounced by 250ms, which never settles while tokens keep arriving, so the newest
 *   lines stayed out of reach. Reading scrollHeight when needed keeps the limit current, and
 *   `autoResize` is off because nothing reads the cached size.
 * - `syncTouch` stays off: phones keep native momentum and the sheet's drag-to-dismiss.
 * - The scroller keeps `data-lenis-prevent`, so the document instance leaves it alone; an instance
 *   ignores that attribute on its own wrapper.
 */
export const CHAT_LENIS_OPTIONS = {
  lerp: 0.1,
  wheelMultiplier: 1,
  smoothWheel: true,
  syncTouch: false,
  autoRaf: true,
  autoResize: false,
  naiveDimensions: true,
} as const

/** The composer textarea and open menus scroll themselves instead of moving the thread. */
export function keepNativeScroll(node: HTMLElement): boolean {
  if (node.localName === 'textarea') return node.scrollHeight > node.clientHeight
  let role = node.getAttribute('role')
  return role === 'menu' || role === 'listbox'
}

export function smoothChatScroll(wrapper: HTMLElement, signal: AbortSignal): Lenis | null {
  if (signal.aborted || prefersReducedMotion()) return null
  let content = wrapper.firstElementChild
  let lenis = new Lenis({
    ...CHAT_LENIS_OPTIONS,
    wrapper,
    content: content instanceof HTMLElement ? content : wrapper,
    eventsTarget: wrapper,
    prevent: keepNativeScroll,
  })
  // A finger on the screen outranks a programmatic glide; Lenis only drives wheel input here.
  let interrupt = () => {
    if (lenis.isScrolling !== 'smooth') return
    lenis.stop()
    lenis.start()
  }
  wrapper.addEventListener('touchstart', interrupt, { passive: true, signal })
  let unregister = registerSmoothScroller(wrapper, {
    scrollTo: (target, options) => lenis.scrollTo(target, options),
    cancel: interrupt,
  })
  signal.addEventListener('abort', () => {
    unregister()
    lenis.destroy()
  }, { once: true })
  return lenis
}
