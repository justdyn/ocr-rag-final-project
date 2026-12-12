import { animate, prefersReducedMotion } from '../../utils/motion.ts'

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
