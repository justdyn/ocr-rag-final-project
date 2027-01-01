/**
 * Shared motion presets (styleguide §5.2).
 * Remix 3 is not React — use framer-motion/dom `animate()` + @remix-run/ui/animation mixins,
 * not React `motion.*` components (those need a React runtime).
 */
import { animate, animateMini, spring as motionSpring } from 'framer-motion/dom'
import { animateEntrance, spring } from '@remix-run/ui/animation'
import { ref } from 'remix/component'

export { animate }

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Gentle list/card entrance mixin for Remix hosts (§5.2 entranceSoft, §5.4 reduced). */
export function entranceSoft() {
  if (prefersReducedMotion()) {
    return animateEntrance({ opacity: 0, duration: 150 })
  }
  return animateEntrance({
    opacity: 0,
    transform: 'translateY(8px)',
    ...spring('smooth'),
  })
}

/** Fast streaming entrance — first real use: chat message bubbles (Phase 7 Step 4). */
export function entranceFast() {
  if (prefersReducedMotion()) {
    return animateEntrance({ opacity: 0, duration: 80 })
  }
  return animateEntrance({
    opacity: 0,
    transform: 'translateY(4px)',
    duration: 120,
  })
}

/**
 * User-turn pill entrance — slides in from slightly right + down with a small
 * scale-up (ChatGPT-style thread, §5.2 preset; snappy = no overshoot on text).
 */
export function entranceUserBubble() {
  if (prefersReducedMotion()) {
    return animateEntrance({ opacity: 0, duration: 80 })
  }
  return animateEntrance({
    opacity: 0,
    transform: 'translate(6px, 4px) scale(0.97)',
    ...spring('snappy'),
  })
}

/**
 * Pin a nested scroller (the full-bleed chat region) to its bottom with a short tween.
 * Lenis owns document scroll (§4.1) — nested overflow regions animate their own
 * scrollTop instead of raw jumps. Framer cannot animate DOM `scrollTop` as a
 * style property (`animate(el, { scrollTop })` is a silent no-op), so we tween
 * the number and assign it in `onUpdate`. Reduced motion = instant jump (§5.4).
 * One animation per element: restart retargets from the current position to the
 * latest bottom during streaming instead of stacking competing tweens.
 */
let activeScrollAnims = new WeakMap<HTMLElement, { stop(): void }>()

/** Bottom scrollTop of a scroller (the browser clamps to this value). */
export function scrollBottomTarget(el: {
  scrollHeight: number
  clientHeight: number
}): number {
  return el.scrollHeight - el.clientHeight
}

/** Node-test seam — framer's rAF loop can't run in node; tests swap a fake. */
export const scrollTweenRef: {
  current: (
    from: number,
    to: number,
    durationSec: number,
    onUpdate: (value: number) => void,
    ease?: (t: number) => number,
  ) => { stop(): void }
} = {
  current: (from, to, durationSec, onUpdate, ease) =>
    animate(from, to, { duration: durationSec, onUpdate, ease }),
}

/**
 * A smooth-scroll engine that owns a scroller (Lenis on the chat thread). While one is registered,
 * programmatic scrolls go through it: writing scrollTop beside it would fight its own animation.
 */
export type SmoothScroller = {
  scrollTo(
    target: number,
    options: { duration: number; easing: (t: number) => number; force?: boolean; onComplete?: () => void },
  ): void
  cancel(): void
  /** Match the engine's cached position to the live scrollTop. */
  sync(): void
  /** True while a programmatic glide runs and the user has not taken over. */
  isBusy(): boolean
}

let smoothScrollers = new WeakMap<HTMLElement, SmoothScroller>()

export function registerSmoothScroller(el: HTMLElement, scroller: SmoothScroller): () => void {
  smoothScrollers.set(el, scroller)
  return () => {
    if (smoothScrollers.get(el) === scroller) smoothScrollers.delete(el)
  }
}

export function smoothScrollerBusy(el: HTMLElement): boolean {
  return smoothScrollers.get(el)?.isBusy() ?? false
}

/** Follow while tokens stream: short, so every frame's retarget stays close behind the newest line. */
export const FOLLOW_SCROLL_SECONDS = 0.2

/** The ↓ button glide grows with distance: a few lines settle quickly, a long thread still reads as travel. */
export function jumpScrollSeconds(distancePx: number): number {
  return Math.min(0.9, Math.max(0.35, distancePx / 2400))
}

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3
const easeOutQuart = (t: number) => 1 - (1 - t) ** 4
let jumpEnds = new WeakMap<HTMLElement, number>()

/**
 * Node-test seam for Menu open/close. `animateMini`, not `animate`: the full engine turns a
 * `transform: 'none'` target into `scale(0)` and rewrites inline styles after they are cleared.
 */
export const menuMotionRef: {
  current: (
    node: HTMLElement,
    to: { opacity: number; transform: string },
    options: { duration: number; ease: 'easeIn' | 'easeOut' },
  ) => { stop(): void; cancel(): void; then(onFinish: () => void): unknown }
} = {
  current: (node, to, options) => animateMini(node, to, options),
}

type Keyframes = Record<string, string[] | number[]>
type SpringTiming = { duration: number; easing: string }

/** Call once per spring, at module load: sampling the curve costs milliseconds on a slow phone. */
export function springTiming(feel: { stiffness: number; damping: number }): SpringTiming {
  let [duration, ...easing] = motionSpring({ keyframes: [0, 1], ...feel }).toString().split(' ')
  return { duration: parseFloat(duration!), easing: easing.join(' ') }
}

/** Node-test seam for the glass chrome springs. */
export const springRef: {
  current: (node: HTMLElement, keyframes: Keyframes, timing: SpringTiming) =>
    { cancel(): void; then(onFinish: () => void): unknown }
} = {
  // One native animation per element; `animateMini` starts one per property and resamples the spring for each.
  // Safari below 17.2 throws on a `linear()` easing, so ask first.
  current: (node, keyframes, { duration, easing }) => {
    let run = node.animate(keyframes as PropertyIndexedKeyframes, {
      duration,
      easing: CSS.supports('animation-timing-function', 'linear(0, 1)') ? easing : 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'both',
    })
    return {
      cancel: () => run.cancel(),
      then: (onFinish) => { run.onfinish = () => { onFinish(); run.cancel() } },
    }
  },
}

/**
 * Runs springs together. The first pose is held while the render that caused the change paints; the
 * springs start two frames later, so its long task cannot eat their frames.
 * Returns a stop function; finishing or stopping clears every inline style they wrote.
 */
export function runSprings(steps: [HTMLElement, Keyframes][], timing: SpringTiming, onEnd?: () => void): () => void {
  if (prefersReducedMotion()) return () => {}
  let left = steps.length
  let springs = steps.map(([node, keyframes]) => {
    let live = true
    let run: ReturnType<typeof springRef.current> | undefined
    let names = Object.keys(keyframes).map((name) => [name, name === 'clipPath' ? 'clip-path' : name] as const)
    let clear = () => {
      if (!live) return
      live = false
      for (let [, property] of names) node.style.removeProperty(property)
      if (--left === 0) onEnd?.()
    }
    for (let [name, property] of names) node.style.setProperty(property, String(keyframes[name]![0]))
    return {
      start() {
        run = springRef.current(node, keyframes, timing)
        run.then(clear)
      },
      stop() {
        if (!live) return
        try { run?.cancel() } finally { clear() }
      },
    }
  })
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => { for (let spring of springs) spring.start() })
  })
  return () => {
    cancelAnimationFrame(frame)
    for (let spring of springs) spring.stop()
  }
}

/** CSS press transition: Remix's `snappy` spring as a linear() easing. */
export const pressSpring = spring.transition('transform', 'snappy')

/** Marks a button `data-pressed` for pointer, Enter and Space; CSS owns the scale and rim. */
export function pressFeedback() {
  return ref((node: HTMLElement, signal) => {
    let press = () => { node.dataset.pressed = 'true' }
    let release = () => { delete node.dataset.pressed }
    node.addEventListener('pointerdown', press, { signal })
    node.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') press() }, { signal })
    for (let type of ['pointerup', 'pointercancel', 'pointerleave', 'blur']) node.addEventListener(type, release, { signal })
    // Sending disables the button mid-press, so its own keyup never fires.
    document.addEventListener('keyup', release, { signal })
  })
}

/**
 * Returns the glide length in ms so the follow scheduler can treat the whole glide as programmatic.
 * `jump` is the ↓ button; `follow` is streaming. A follow request during a jump keeps the jump's
 * remaining time, so new tokens retarget the glide instead of cutting it short.
 * `onComplete` runs when the registered scroller finishes, or right after the reduced-motion jump.
 */
export function animateScrollBottom(
  el: HTMLElement,
  mode: 'follow' | 'jump' = 'follow',
  onComplete?: () => void,
): number {
  if (prefersReducedMotion()) {
    el.scrollTop = el.scrollHeight
    onComplete?.()
    return 0
  }
  let from = el.scrollTop
  let to = scrollBottomTarget(el)
  let now = performance.now()
  let seconds = FOLLOW_SCROLL_SECONDS
  if (mode === 'jump') {
    seconds = jumpScrollSeconds(Math.abs(to - from))
    jumpEnds.set(el, now + seconds * 1000)
  } else {
    let left = (jumpEnds.get(el) ?? 0) - now
    if (left > seconds * 1000) seconds = left / 1000
  }
  let easing = mode === 'jump' ? easeOutQuart : easeOutCubic
  activeScrollAnims.get(el)?.stop()
  activeScrollAnims.delete(el)
  let smooth = smoothScrollers.get(el)
  if (smooth) {
    smooth.scrollTo(to, { duration: seconds, easing, force: true, onComplete })
  } else {
    activeScrollAnims.set(el, scrollTweenRef.current(from, to, seconds, (value) => {
      el.scrollTop = value
    }, easing))
  }
  return seconds * 1000
}

/**
 * The user scrolled away: drop the pending bottom glide so it cannot drag them back down.
 * A registered smooth scroller needs nothing here, since its own wheel input already replaced the glide.
 */
export function stopScrollBottom(el: HTMLElement): void {
  activeScrollAnims.get(el)?.stop()
  activeScrollAnims.delete(el)
  jumpEnds.delete(el)
}

/** Instant move, then sync the engine so its next glide starts from here. */
export function setScrollTopSynced(el: HTMLElement, top: number): void {
  stopScrollBottom(el)
  el.scrollTop = top
  smoothScrollers.get(el)?.sync()
}

export function pinScrollBottom(el: HTMLElement): void {
  setScrollTopSynced(el, scrollBottomTarget(el))
}

/**
 * ↓ fab show/hide — CSS owns visibility through `data-visible` (scrollFabStyle,
 * CV-4). No inline opacity/pointer-events: Framer's inline writes overrode the
 * `[data-visible]` CSS contract, leaving the fab stuck hidden or unclickable.
 */
export function animateScrollFab(el: HTMLElement, visible: boolean): void {
  el.dataset.visible = visible ? 'true' : 'false'
}

/** Staggered 3-dot pulse while streaming; reduced motion leaves dots static. */
let generatingDotControls: { stop(): void }[] = []

export function animateGeneratingDots(dots: HTMLElement[], active: boolean): void {
  for (let c of generatingDotControls) c.stop()
  generatingDotControls = []
  for (let dot of dots) {
    dot.style.opacity = '0.45'
    dot.style.transform = 'none'
  }
  if (!active || prefersReducedMotion() || dots.length === 0) return
  generatingDotControls = dots.map((dot, index) =>
    animate(
      dot,
      { opacity: [0.35, 1, 0.35], scale: [0.85, 1, 0.85] },
      {
        duration: 0.9,
        repeat: Infinity,
        ease: 'easeInOut',
        delay: index * 0.15,
      },
    ),
  )
}

/**
 * Dropzone drag-over feedback (§5.1 file upload).
 * opacity-only when prefers-reduced-motion.
 */
export function animateDropzone(el: Element, active: boolean): void {
  if (prefersReducedMotion()) {
    animate(el, { opacity: active ? 1 : 0.92 }, { duration: 0.12 })
    return
  }
  animate(
    el,
    { scale: active ? 1.01 : 1 },
    { type: 'spring', stiffness: 420, damping: 28 },
  )
}

/**
 * Accordion-style panel open/close via framer-motion/dom (§5.2 expandCollapse).
 * First real use: knowledge detail “Add file” panel. Opacity-only when reduced motion (§5.4).
 */
export function animateExpandCollapse(el: HTMLElement, open: boolean): void {
  if (prefersReducedMotion()) {
    el.hidden = !open
    el.style.height = ''
    el.style.overflow = ''
    el.style.opacity = open ? '1' : '0'
    return
  }

  if (open) {
    el.hidden = false
    el.style.overflow = 'hidden'
    el.style.height = '0px'
    el.style.opacity = '0'
    let target = el.scrollHeight
    animate(
      el,
      { height: [0, target], opacity: [0, 1] },
      { type: 'spring', stiffness: 380, damping: 32 },
    ).then(() => {
      el.style.height = 'auto'
      el.style.overflow = ''
    })
    return
  }

  let from = el.scrollHeight
  el.style.overflow = 'hidden'
  el.style.height = `${from}px`
  animate(
    el,
    { height: [from, 0], opacity: [1, 0] },
    { type: 'spring', stiffness: 420, damping: 36 },
  ).then(() => {
    el.hidden = true
    el.style.height = ''
    el.style.overflow = ''
  })
}

/** Absolute dropdown/popover fade (account menu) — height expandCollapse is for in-flow panels. */
export function animateMenuFade(el: HTMLElement, open: boolean): void {
  if (prefersReducedMotion()) {
    el.hidden = !open
    el.style.opacity = open ? '1' : '0'
    return
  }
  if (open) {
    el.hidden = false
    el.style.opacity = '0'
    animate(el, { opacity: 1 }, { duration: 0.15 })
    return
  }
  animate(el, { opacity: 0 }, { duration: 0.12 }).then(() => {
    el.hidden = true
  })
}

/**
 * Button pending spinner — rotates a spinner element while a form submits.
 * Reduced motion: leaves spinner static (no loop). Returns { stop(): void } for cleanup.
 */
export function animateButtonPending(spinner: HTMLElement): { stop(): void } {
  if (prefersReducedMotion()) return { stop: () => {} }
  let controls = animate(spinner, { rotate: [0, 360] }, { duration: 1, repeat: Infinity, ease: 'linear' })
  return controls
}

/** @deprecated Prefer animateExpandCollapse — kept as the §5.2 preset name alias. */
export function expandCollapse(el: HTMLElement, open: boolean): void {
  animateExpandCollapse(el, open)
}
