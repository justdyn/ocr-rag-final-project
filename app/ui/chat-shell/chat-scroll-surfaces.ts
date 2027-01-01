import {
  anchorScrollTop,
  distanceFromBottom,
  followingAfterResize,
  restorePlan,
  scaledAnchorOffset,
  surfaceOf,
  type ReviewerMode,
  type ScrollSnapshot,
} from '../../utils/chat-scroll.ts'
import type { ChatMessage } from '../../utils/chat-types.ts'
import { setScrollTopSynced } from '../../utils/motion.ts'

/** The glass header overlays the region's top padding, so reading starts below it. */
function contentTop(region: HTMLElement): number {
  return region.getBoundingClientRect().top + (parseFloat(getComputedStyle(region).paddingTop) || 0)
}

/** Message rows only: source citations and file cards are `li` nested deeper. */
function threadRows(region: HTMLElement): HTMLElement[] {
  return [...region.querySelectorAll<HTMLElement>('ul[aria-live="polite"] > li')]
}

/** Between the header and the sticky composer dock. Controls on the dock itself are never under it. */
export function isInsideVisible(region: HTMLElement, el: HTMLElement): boolean {
  let box = el.getBoundingClientRect()
  let dock = region.querySelector<HTMLElement>('[data-composer-dock]')
  let covered = dock && !dock.contains(el) && getComputedStyle(dock).position === 'sticky'
  let bottom = covered ? dock!.getBoundingClientRect().top : region.getBoundingClientRect().bottom
  return box.top >= contentTop(region) && box.bottom <= bottom
}

const FOCUSABLE = ':is(button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"]))'

/** First control in the messages that is in view, so Tab continues from where the user is reading. */
export function firstVisibleFocusable(region: HTMLElement): HTMLElement | null {
  return [...region.querySelectorAll<HTMLElement>(`ul[aria-live="polite"] ${FOCUSABLE}`)].find((el) =>
    !el.hasAttribute('disabled') && !el.closest('[inert]') &&
    el.checkVisibility({ visibilityProperty: true }) && isInsideVisible(region, el)) ?? null
}

/**
 * The page and the floating chat share one scroller but keep their own reading positions
 * (chat-viewport-floating-scroll.md CV-15 to CV-18).
 */
export function createScrollSurfaces(opts: {
  getRegion: () => HTMLElement | null
  getMessages: () => ChatMessage[]
  getFollowing: () => boolean
  setFollowing: (following: boolean) => void
  placeNow: (place: (el: HTMLElement) => void) => void
  pinNow: () => void
  syncFab: () => void
  queueTask: (task: () => void) => void
}) {
  let saved: { page?: ScrollSnapshot; floating?: ScrollSnapshot } = {}
  let lastMode: ReviewerMode | null = null

  function visibleRegion() {
    let region = opts.getRegion()
    return region && region.clientHeight > 0 ? region : null
  }

  function snapshot(region: HTMLElement): ScrollSnapshot {
    let top = contentTop(region)
    let rows = threadRows(region)
    let index = rows.findIndex((row) => row.getBoundingClientRect().bottom > top)
    let localId = opts.getMessages()[index]?.localId
    let box = rows[index]?.getBoundingClientRect()
    return {
      following: followingAfterResize(opts.getFollowing(), distanceFromBottom(region)),
      anchor: localId && box ? { localId, offset: box.top - top, height: box.height } : null,
    }
  }

  function restore(surface: 'page' | 'floating') {
    let region = visibleRegion()
    if (!region) return
    let state = saved[surface]
    let index = opts.getMessages().findIndex((message) => message.localId === state?.anchor?.localId)
    let row = threadRows(region)[index]
    if (restorePlan(state, Boolean(row)).kind === 'anchor' && state?.anchor && row) {
      let box = row.getBoundingClientRect()
      let offset = scaledAnchorOffset(state.anchor, box.height)
      opts.setFollowing(false)
      opts.placeNow((el) => setScrollTopSynced(
        el, anchorScrollTop(el.scrollTop, box.top, contentTop(el), offset),
      ))
    } else {
      opts.setFollowing(true)
      opts.pinNow()
    }
    opts.syncFab()
  }

  return {
    /** Call inside render, while the DOM still shows the old mode. Reads layout and queues work only. */
    onRender(mode: ReviewerMode) {
      if (mode === lastMode) return
      let outgoing = lastMode && surfaceOf(lastMode)
      let incoming = surfaceOf(mode)
      let region = visibleRegion()
      if (outgoing && region) saved[outgoing] = snapshot(region)
      if (lastMode && incoming) opts.queueTask(() => restore(incoming))
      lastMode = mode
    },
    /**
     * Full view to split widens the chat column from almost nothing, rewrapping it every frame. Place
     * the saved position again on each one, and say so: a clamp on the way is not the user at the bottom.
     */
    holdWhileColumnsMove(): boolean {
      let host = opts.getRegion()?.closest<HTMLElement>('[data-chat-host]')
      let surface = lastMode && surfaceOf(lastMode)
      if (!host?.style.gridTemplateColumns || !surface) return false
      restore(surface)
      return true
    },
    /** New conversation: the rows on screen belong to the old one, so the next render saves nothing. */
    reset() {
      saved = {}
      lastMode = null
    },
  }
}
