import { ref, type Handle } from 'remix/component'
import { animate } from 'framer-motion/dom'
import { prefersReducedMotion } from '../../utils/motion.ts'

export function Spinner(handle: Handle<{ label?: string; decorative?: boolean }>) {
  return () => {
    let { label = 'Loading', decorative } = handle.props
    return <span role={decorative ? undefined : 'status'} aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : label} className="inline-flex size-oai-8 shrink-0">
      <span className="size-full rounded-oai-full border-2 border-current border-e-transparent"
        mix={ref((element, signal) => {
          if (prefersReducedMotion()) return
          let controls = animate(element, { transform: ['rotate(0deg)', 'rotate(360deg)'] }, {
            duration: 0.8, ease: 'linear', repeat: 5,
          })
          function clear() {
            controls.cancel()
            element.style.removeProperty('transform')
            signal.removeEventListener('abort', clear)
          }
          signal.addEventListener('abort', clear, { once: true })
          void controls.then(clear, () => {})
        })} />
    </span>
  }
}

export function Skeleton(handle: Handle<{ label?: string }>) {
  return () => <div role="status" aria-label={handle.props.label ?? 'Loading content'} className="grid gap-oai-4">
    <span aria-hidden="true" className="h-oai-8 w-2/3 rounded-oai-md bg-oai-bg-secondary" />
    <span aria-hidden="true" className="h-oai-6 w-full rounded-oai-md bg-oai-bg-secondary" />
  </div>
}
