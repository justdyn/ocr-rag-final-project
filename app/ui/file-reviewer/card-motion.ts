import { prefersReducedMotion, springTiming } from '../../utils/motion.ts'

/**
 * Curves fitted to a 60fps screen recording of ChatGPT's floating chat card. Both directions
 * decelerate: the box size follows a critically damped spring (about 70% at 80ms, 95% at 150ms).
 * Opening drifts in from the button side with a ~3% overshoot; closing travels to the button
 * faster than it shrinks while the content inside fades. Sampled once at module load, as
 * springTiming asks.
 */
export const OPEN_MOVE = springTiming({ stiffness: 900, damping: 45 })
export const OPEN_SIZE = springTiming({ stiffness: 1000, damping: 63 })
export const CLOSE_MOVE = springTiming({ stiffness: 4900, damping: 140 })
export const CLOSE_SIZE = springTiming({ stiffness: 1225, damping: 70 })
export type CardTiming = typeof OPEN_SIZE

/** Matches `borderRadius` on the full-chat card in main-styles.ts. */
export const CARD_RADIUS = 20
/** The Open chat button: fixed bottom-6 right-6 size-11. */
export const CHAT_BUTTON_SIZE = 44
const CHAT_BUTTON_INSET = 24
/** Opening starts this far along the line from the card's corner to the button, as in the recording. */
const OPEN_START_SHARE = 0.25

export type Box = { left: number; top: number; width: number; height: number }
export type Pose = { transform?: string; opacity?: number; clipPath?: string }
/** `pseudo` animates the node's `::before` layer instead of the node (the panel behind the content). */
export type CardStep = { node: HTMLElement; from: Pose; to: Pose; timing: CardTiming; pseudo?: '::before' }
export type CardMotion = {
  /** Resolves `true` when every step reached its end pose, `false` when stopped first. */
  finished: Promise<boolean>
  /** Cancels and removes every inline style the motion wrote. */
  stop(): void
  /** Removes the end pose left inline by a finished motion. */
  clear(): void
}

const px = (value: number) => `${Number(value.toFixed(2))}px`

export function chatButtonBox(viewportWidth: number, viewportHeight: number): Box {
  let size = CHAT_BUTTON_SIZE
  return { left: viewportWidth - CHAT_BUTTON_INSET - size, top: viewportHeight - CHAT_BUTTON_INSET - size, width: size, height: size }
}

/**
 * Clips `node` to a `width` × `height` box pinned to the card's bottom-right corner. Content keeps
 * its size and stays pinned to that corner, so the card reveals or hides like a panel instead of
 * zooming. The header is a separate element over the card's top band; offsets in the card's frame
 * keep both clipped as one box (negative insets are allowed).
 */
export function cornerClip(node: Box, card: Box, width: number, height: number, radius: number): string {
  let top = card.top + card.height - height - node.top
  let right = node.left + node.width - (card.left + card.width)
  let bottom = node.top + node.height - (card.top + card.height)
  let left = card.left + card.width - width - node.left
  return `inset(${px(top)} ${px(right)} ${px(bottom)} ${px(left)} round ${px(radius)})`
}

/**
 * The three poses of a card part: resting open, where opening starts, and tucked into the button.
 * The box itself never fades: it stays solid white and lands as the button; only its content fades.
 */
export function cardPoses(node: Box, card: Box, button: Box) {
  let dx = button.left + button.width - (card.left + card.width)
  let dy = button.top + button.height - (card.top + card.height)
  let small = cornerClip(node, card, button.width, button.height, button.width / 2)
  return {
    open: { transform: 'translate(0px, 0px)', clipPath: cornerClip(node, card, card.width, card.height, CARD_RADIUS) },
    start: { transform: `translate(${px(dx * OPEN_START_SHARE)}, ${px(dy * OPEN_START_SHARE)})`, clipPath: small },
    tucked: { transform: `translate(${px(dx)}, ${px(dy)})`, clipPath: small },
  } satisfies Record<string, Pose>
}

/**
 * Where a node is on screen right now, mid-animation included, so a reversal starts from there.
 * The clip comes from the node while closing and from its `::before` panel while opening;
 * no clip comes back as `undefined` and the caller fills in its open clip.
 */
export function readPose(node: HTMLElement): Pose {
  let style = getComputedStyle(node)
  let pose: Pose = { transform: style.transform === 'none' ? 'translate(0px, 0px)' : style.transform }
  let clip = [style.clipPath, getComputedStyle(node, '::before').clipPath].find((value) => value && value !== 'none')
  if (clip) pose.clipPath = clip
  return pose
}

function supportsLinearEasing() {
  return typeof CSS !== 'undefined' && CSS.supports('animation-timing-function', 'linear(0, 1)')
}

/**
 * Node-test seam. Native Web Animations with the Framer-sampled spring as a `linear()` easing:
 * transform and opacity run on the compositor thread. Safari below 17.2 has no `linear()`.
 * Created paused: `fill: 'both'` shows the first keyframe until `play()`, pseudo-elements included.
 */
export const cardMotionRef: {
  current: (node: HTMLElement, keyframes: Record<string, (string | number)[]>, timing: CardTiming, pseudo?: '::before') =>
    { play(): void; cancel(): void; onFinish(done: () => void): void }
} = {
  current: (node, keyframes, { duration, easing }, pseudo) => {
    let run = node.animate(keyframes as PropertyIndexedKeyframes, {
      duration,
      easing: supportsLinearEasing() ? easing : 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'both',
      pseudoElement: pseudo,
    })
    run.pause()
    return { play: () => run.play(), cancel: () => run.cancel(), onFinish: (done) => { run.onfinish = done } }
  },
}

function writePose(node: HTMLElement, pose: Pose) {
  if (pose.transform !== undefined) node.style.transform = pose.transform
  if (pose.opacity !== undefined) node.style.opacity = String(pose.opacity)
  if (pose.clipPath !== undefined) node.style.clipPath = pose.clipPath
}

/**
 * Runs the steps together, each with its own spring. With `holdFrames`, the first pose is held while
 * the render that mounted the card paints, so that long frame cannot eat the start of the motion.
 * `will-change` lets the browser raster the layer during the hold. `mark` is an attribute set on
 * every node for the motion's lifetime (CSS uses it to draw the `::before` panel).
 */
export function startCardMotion(steps: CardStep[], options: { holdFrames?: number; mark?: string } = {}): CardMotion {
  let runs: ReturnType<typeof cardMotionRef.current>[] = []
  let frame = 0
  let settled = false
  let resolve: (completed: boolean) => void = () => {}
  let finished = new Promise<boolean>((done) => { resolve = done })
  let settle = (completed: boolean) => {
    if (settled) return
    settled = true
    resolve(completed)
  }
  let nodes = [...new Set(steps.map((step) => step.node))]
  let clear = () => {
    for (let node of nodes) {
      for (let property of ['transform', 'opacity', 'clip-path', 'will-change']) node.style.removeProperty(property)
      if (options.mark) node.removeAttribute(options.mark)
    }
  }
  let stop = () => {
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    for (let run of runs) run.cancel()
    clear()
    settle(false)
  }

  for (let node of nodes) {
    node.style.willChange = 'transform, opacity, clip-path'
    if (options.mark) node.setAttribute(options.mark, '')
  }
  if (prefersReducedMotion() || steps.length === 0) {
    for (let step of steps) if (!step.pseudo) writePose(step.node, step.to)
    settle(true)
    return { finished, stop, clear }
  }

  let left = steps.length
  runs = steps.map(({ node, from, to, timing, pseudo }) => {
    let keyframes: Record<string, (string | number)[]> = {}
    for (let key of ['transform', 'opacity', 'clipPath'] as const) {
      if (to[key] !== undefined) keyframes[key] = [from[key] ?? to[key]!, to[key]!]
    }
    let run = cardMotionRef.current(node, keyframes, timing, pseudo)
    run.onFinish(() => {
      if (settled || --left > 0) return
      // End pose inline first, then drop the animations: nothing snaps back for a frame.
      // A `::before` panel needs nothing: it goes away with `mark` when the caller clears.
      for (let step of steps) if (!step.pseudo) writePose(step.node, step.to)
      for (let other of runs) other.cancel()
      settle(true)
    })
    return run
  })
  let start = () => {
    frame = 0
    for (let run of runs) run.play()
  }
  let hold = (left: number) => {
    frame = requestAnimationFrame(() => (left > 1 ? hold(left - 1) : start()))
  }
  if ((options.holdFrames ?? 0) > 0) hold(options.holdFrames!)
  else start()
  return { finished, stop, clear }
}
