import { animate, prefersReducedMotion } from '../../utils/motion.ts'

export type Tracks = [number, number]

/** Parse a resolved two-column `grid-template-columns` ("456px 800px") into pixels. */
export function parseTracks(value: string): Tracks | null {
  const parts = value.trim().split(/\s+/).map((part) => Number.parseFloat(part))
  return parts.length === 2 && parts.every(Number.isFinite) ? [parts[0]!, parts[1]!] : null
}

export function trackAt(from: Tracks, to: Tracks, progress: number): Tracks {
  return [from[0] + (to[0] - from[0]) * progress, from[1] + (to[1] - from[1]) * progress]
}

/**
 * Split <-> full view: tween the host's two grid columns with framer-motion so the
 * reviewer column grows from the right edge toward the left (and back). Inline
 * `grid-template-columns` is written per frame and always cleared on finish/abort.
 */
export function reviewerTracksAnimation(host: HTMLElement, from: Tracks, to: Tracks, duration: number, signal: AbortSignal) {
  if (signal.aborted || prefersReducedMotion() || (from[0] === to[0] && from[1] === to[1])) return Promise.resolve()
  const write = (tracks: Tracks) => { host.style.gridTemplateColumns = `${tracks[0]}px ${tracks[1]}px` }
  write(from)
  const animation = animate(0, 1, { duration, ease: reviewerEase, onUpdate: (progress: number) => write(trackAt(from, to, progress)) })
  return new Promise<void>(resolve => {
    function clear() {
      signal.removeEventListener('abort', clear)
      animation.stop()
      host.style.removeProperty('grid-template-columns')
      resolve()
    }
    signal.addEventListener('abort', clear, { once: true })
    void animation.then(clear, clear)
  })
}

export const reviewerEase = [.22, 1, .36, 1] as const

export function motionSeconds(speed: 'fast' | 'base' | 'slow') {
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue(`--motion-${speed}`)) / 1000
}

export function reviewerAnimation(element: HTMLElement, keyframes: Parameters<typeof animate>[1], duration: number, signal: AbortSignal, delay = 0) {
  if (signal.aborted || prefersReducedMotion()) return Promise.resolve()
  const animation = animate(element, keyframes, { duration, delay, ease: reviewerEase })
  return new Promise<void>(resolve => {
    function clear() {
      signal.removeEventListener('abort', clear)
      animation.stop()
      element.style.removeProperty('opacity')
      element.style.removeProperty('transform')
      resolve()
    }
    signal.addEventListener('abort', clear, { once: true })
    void animation.then(() => requestAnimationFrame(() => { if (!signal.aborted) clear() }), clear)
  })
}
