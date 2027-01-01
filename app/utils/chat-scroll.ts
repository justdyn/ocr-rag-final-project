/**
 * Chat viewport scroll helpers (prd-chat-viewport CV-1…CV-3).
 * Pure math + rAF coalesce — no DOM imports from actions/ui.
 */

export const CHAT_BOTTOM_THRESHOLD_PX = 80

/**
 * After a programmatic scroll our tween fires scroll events on the region —
 * and lands short of the bottom whenever content grew mid-tween. The scroll
 * handler must ignore those events or follow dies mid-stream (CV-2). Refreshed
 * on every programmatic scroll so retargets stay covered.
 */
export const PROGRAMMATIC_SCROLL_GRACE_MS = 300

export function distanceFromBottom(el: {
  scrollHeight: number
  scrollTop: number
  clientHeight: number
}): number {
  return el.scrollHeight - el.scrollTop - el.clientHeight
}

export function isNearBottom(
  el: {
    scrollHeight: number
    scrollTop: number
    clientHeight: number
  },
  thresholdPx = CHAT_BOTTOM_THRESHOLD_PX,
): boolean {
  return distanceFromBottom(el) <= thresholdPx
}

/**
 * Should a scroll event update follow state? Programmatic tweens only ever
 * move scrollTop downward, so any upward movement is a user scroll — evaluate
 * it even inside the grace window (CV-3 scroll-up pauses follow mid-stream).
 */
export function shouldEvaluateScroll(opts: {
  top: number
  lastTop: number | null
  isProgrammaticScroll: boolean
}): boolean {
  if (opts.lastTop !== null && opts.top < opts.lastTop) return true
  return !opts.isProgrammaticScroll
}

/**
 * Below this distance from the bottom, an upward scrollTop change is the browser clamping to a
 * shorter thread (the composer shrank after Send), not the user scrolling.
 */
export const SCROLL_CLAMP_EPSILON_PX = 2

/**
 * Follow state after a scroll event: `false` pauses, `true` resumes, `null` leaves it alone.
 * Any upward move by the user pauses follow, even inside the 80px band: smooth wheel scrolling
 * moves a few pixels per frame, and judging those by distance kept follow on and pulled the
 * thread back down on the next token.
 */
export function followAfterScroll(opts: {
  top: number
  lastTop: number | null
  distance: number
  isProgrammaticScroll: boolean
  thresholdPx?: number
}): boolean | null {
  if (opts.lastTop !== null && opts.top < opts.lastTop) {
    return opts.distance > SCROLL_CLAMP_EPSILON_PX ? false : null
  }
  if (opts.isProgrammaticScroll) return null
  return opts.distance <= (opts.thresholdPx ?? CHAT_BOTTOM_THRESHOLD_PX)
}

/** ↓ shows only from the measured distance, and never on an empty chat. */
export function scrollFabVisible(distance: number, messageCount: number): boolean {
  return distance > CHAT_BOTTOM_THRESHOLD_PX && messageCount > 0
}

export type ViewportResize = { clientHeight: number; prevClientHeight: number; contentGrew: boolean }

/** What a region or content resize asks for (CV-11). Zero height means the reviewer hid the chat column. */
export function resizeAction(
  { clientHeight, prevClientHeight, contentGrew, following, rewrapped }:
    ViewportResize & { following: boolean; rewrapped?: boolean },
): 'ignore' | 'pin' | 'follow' | 'sync' {
  if (clientHeight === 0) return 'ignore'
  // A new width rewraps the whole thread (split opens or closes), so it pins like a new height.
  if (following && (rewrapped || clientHeight !== prevClientHeight)) return 'pin'
  if (following && contentGrew) return 'follow'
  return 'sync'
}

/** At the bottom means following, whoever moved the thread there (CV-20). */
export function followingAfterResize(following: boolean, distance: number): boolean {
  return following || distance <= SCROLL_CLAMP_EPSILON_PX
}

export type ReviewerMode = 'none' | 'split' | 'full' | 'full-chat' | 'sheet-chat'

/** Which reading position a reviewer mode shows; `full` hides the chat. */
export function surfaceOf(mode: ReviewerMode): 'page' | 'floating' | null {
  if (mode === 'none' || mode === 'split') return 'page'
  if (mode === 'full-chat' || mode === 'sheet-chat') return 'floating'
  return null
}

/** `offset` is the message's top measured from the content top; `height` lets it survive a rewrap. */
export type ScrollSnapshot = {
  following: boolean
  anchor: { localId: string; offset: number; height: number } | null
}

/** Reading inside a message keeps the fraction read; a message below the reading line keeps its gap. */
export function scaledAnchorOffset(anchor: { offset: number; height: number }, newHeight: number): number {
  return anchor.offset < 0 && anchor.height > 0 ? anchor.offset * newHeight / anchor.height : anchor.offset
}

export function restorePlan(snapshot: ScrollSnapshot | undefined, anchorFound: boolean): { kind: 'pin' | 'anchor' } {
  return { kind: !snapshot || snapshot.following || !anchorFound ? 'pin' : 'anchor' }
}

/** scrollTop that puts a row back at its saved offset from the content top. */
export function anchorScrollTop(currentTop: number, rowTop: number, contentTop: number, offset: number): number {
  return currentTop + (rowTop - contentTop) - offset
}

export type FollowScrollMode = 'follow' | 'jump'

/** One scroll action per animation frame while content grows (SSE tokens). */
export function createFollowScrollScheduler(opts: {
  getEl: () => HTMLElement | null
  shouldFollow: () => boolean
  /** May return the glide length in ms; a glide longer than the grace window extends it. */
  scrollToBottom: (el: HTMLElement, mode: FollowScrollMode) => number | void
  /** Instant move to the bottom, used by `pinNow`. */
  pinToBottom?: (el: HTMLElement) => void
  /** True while our own glide still runs; late frames can outlast the wall-clock grace. */
  isBusy?: () => boolean
}): {
  schedule: () => void
  followNow: () => void
  pinNow: () => void
  /** Instant move of our own, counted as programmatic. */
  placeNow: (place: (el: HTMLElement) => void) => void
  cancel: () => void
  /** True while scroll events on the region are ours, not the user's. */
  isProgrammaticScroll: () => boolean
} {
  let rafId = 0
  let programmaticUntil = 0

  function run(el: HTMLElement, mode: FollowScrollMode) {
    programmaticUntil = Date.now() + PROGRAMMATIC_SCROLL_GRACE_MS
    let ms = opts.scrollToBottom(el, mode)
    if (typeof ms === 'number' && ms > 0) {
      programmaticUntil = Math.max(programmaticUntil, Date.now() + ms + 100)
    }
  }

  function cancel() {
    if (rafId === 0) return
    if (typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId)
    }
    rafId = 0
  }

  function schedule() {
    if (rafId !== 0) return
    if (typeof requestAnimationFrame !== 'function') {
      let el = opts.getEl()
      if (el && opts.shouldFollow()) run(el, 'follow')
      return
    }
    rafId = requestAnimationFrame(() => {
      rafId = 0
      let el = opts.getEl()
      if (el && opts.shouldFollow()) run(el, 'follow')
    })
  }

  /** Immediate programmatic jump (↓ fab) — ignores shouldFollow. */
  function followNow() {
    cancel()
    let el = opts.getEl()
    if (el) run(el, 'jump')
  }

  function placeNow(place: (el: HTMLElement) => void) {
    cancel()
    let el = opts.getEl()
    if (!el) return
    programmaticUntil = Date.now() + PROGRAMMATIC_SCROLL_GRACE_MS
    place(el)
  }

  /** Open and resize: land at the bottom in one step, with no glide. */
  function pinNow() {
    placeNow((el) => opts.pinToBottom?.(el))
  }

  function isProgrammaticScroll() {
    return Date.now() < programmaticUntil || (opts.isBusy?.() ?? false)
  }

  return { schedule, followNow, pinNow, placeNow, cancel, isProgrammaticScroll }
}
