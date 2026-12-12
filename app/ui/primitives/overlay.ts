import { animate } from 'framer-motion/dom'
import { prefersReducedMotion } from '../../utils/motion.ts'

export function reveal(node: HTMLElement, duration: 'menu' | 'tooltip' | 'dialog' | 'sheet' | 'toast', signal: AbortSignal) {
  if (prefersReducedMotion() || signal.aborted) return
  let style = getComputedStyle(node)
  let ms = duration === 'dialog' || duration === 'sheet'
    ? Number.parseFloat(style.getPropertyValue('--motion-base'))
    : Number.parseFloat(style.getPropertyValue(`--duration-oai-${duration}`))
  let start = duration === 'sheet' ? 'translateY(100%)' : duration === 'dialog' ? 'translateY(8px) scale(0.98)' : 'translateY(4px)'
  let motion = animate(node, { opacity: [0, 1], transform: [start, 'translateY(0) scale(1)'] }, {
    duration: ms / 1000, ease: [0.22, 1, 0.36, 1],
  })
  function clear() {
    motion.cancel()
    node.style.removeProperty('opacity')
    node.style.removeProperty('transform')
    signal.removeEventListener('abort', clear)
  }
  signal.addEventListener('abort', clear, { once: true })
  void motion.then(clear, () => {})
}

export function placeOverlay(anchor: HTMLElement, panel: HTMLElement, side: 'above' | 'below' | 'end' | 'end-bottom') {
  let target = anchor.getBoundingClientRect()
  let { width, height } = panel.getBoundingClientRect()
  let view = anchor.ownerDocument.defaultView!
  let gap = 4
  let leftSpace = target.left - gap
  let rightSpace = view.innerWidth - target.right - gap
  let above = target.top - gap
  let below = view.innerHeight - target.bottom - gap
  let rtl = getComputedStyle(anchor).direction === 'rtl'
  let end = side === 'end' || side === 'end-bottom'
  let prefersLeft = rtl ? leftSpace >= width || leftSpace >= rightSpace : rightSpace < width && leftSpace > rightSpace
  let prefersAbove = side === 'above' ? above >= height || above >= below : below < height && above > below
  let left = end ? (prefersLeft ? target.left - width - gap : target.right + gap) : (rtl ? target.right - width : target.left)
  let top = side === 'end-bottom' ? target.bottom - height : end ? target.top : prefersAbove ? target.top - height - gap : target.bottom + gap
  panel.style.left = `${Math.max(gap, Math.min(left, view.innerWidth - width - gap))}px`
  panel.style.top = `${Math.max(gap, Math.min(top, view.innerHeight - height - gap))}px`
}
