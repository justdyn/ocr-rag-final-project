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

/**
 * Lenis glides from its cached position, which a chat switch or an instant pin leaves stale until the
 * next scroll event. Reset only on real drift: a reset also stops the user's own wheel smoothing.
 */
export function syncLenisToScroll(lenis: { animatedScroll: number; actualScroll: number; reset(): void }) {
  if (Math.abs(lenis.animatedScroll - lenis.actualScroll) > 1) lenis.reset()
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
  // `reset` is private in Lenis' types, but it is the only call that both re-reads scrollTop and ends the glide.
  let position = lenis as unknown as Parameters<typeof syncLenisToScroll>[0]
  let programmatic = false
  let release = () => { programmatic = false }
  for (let type of ['wheel', 'touchstart', 'keydown']) {
    wrapper.addEventListener(type, release, { passive: true, signal })
  }
  let unregister = registerSmoothScroller(wrapper, {
    scrollTo: (target, options) => {
      syncLenisToScroll(position)
      programmatic = true
      lenis.scrollTo(target, { ...options, onComplete: () => { release(); options.onComplete?.() } })
    },
    cancel: interrupt,
    // A pin replaces any glide, and the reset drops that glide's onComplete, so release here too.
    sync: () => { release(); syncLenisToScroll(position) },
    isBusy: () => programmatic,
  })
  signal.addEventListener('abort', () => {
    unregister()
    lenis.destroy()
  }, { once: true })
  return lenis
}
