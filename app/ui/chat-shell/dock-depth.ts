import { animate } from 'framer-motion/dom'
import { animateGeneratingDots, prefersReducedMotion } from '../../utils/motion.ts'

export function paintGeneratingIndicator(element: HTMLElement | null, dots: HTMLElement[], active: boolean) {
  if (element) element.dataset.visible = String(active)
  animateGeneratingDots(dots, active)
}

export function updateDockDepth(node: HTMLElement, scrolled: boolean, previous?: ReturnType<typeof animate>) {
  let property = '--chat-dock-depth'
  let from = parseFloat(node.style.getPropertyValue(property)) || 0
  let to = Number(scrolled)
  previous?.stop()
  if (from === to) return
  if (prefersReducedMotion()) {
    node.style.setProperty(property, String(to))
    return
  }
  return animate(from, to, {
    duration: 0.16,
    ease: 'easeOut',
    onUpdate: value => node.style.setProperty(property, String(value)),
  })
}
