import { animate } from 'framer-motion/dom'

const running = new WeakMap<HTMLElement, () => void>()

export function wizardMotion(element: HTMLElement, values: Partial<Record<'transform' | 'opacity', string[]>>, done?: () => void) {
  running.get(element)?.()
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    done?.()
    return
  }
  element.style.willChange = Object.keys(values).join(', ')
  const animation = animate(element, values, { duration: 0.2, ease: [0.2, 0, 0, 1] })
  function clear() {
    running.delete(element)
    element.style.removeProperty('will-change')
    for (const property of Object.keys(values)) element.style.removeProperty(property)
  }
  function cancel() {
    animation.cancel()
    clear()
  }
  running.set(element, cancel)
  void animation.finished.then(() => requestAnimationFrame(() => {
    if (running.get(element) !== cancel) return
    clear()
    done?.()
  }), () => {
    if (running.get(element) === cancel) clear()
  })
}

export function cancelWizardMotion(root: HTMLElement | null) {
  root?.querySelectorAll<HTMLElement>('[data-wizard-motion]').forEach((element) => running.get(element)?.())
}
