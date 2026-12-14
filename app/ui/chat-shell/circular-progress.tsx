/**
 * 28px SVG progress ring driven by framer-motion's vanilla `animate()`.
 * Remix components are not React, so we animate the DOM node via `ref`
 * instead of <motion.circle>. Always determinate: the ring grows from the
 * last value to the new one, so the user can read how far along it is.
 */
import { css, ref, type Handle } from 'remix/component'
import { animate } from 'framer-motion/dom'

import { circularProgressStroke } from '../../utils/circular-progress.ts'

const RING_RADIUS = 12
const RING_SIZE = 28
const VIEW = 32

const ringSvgStyle = css({ display: 'block', transform: 'rotate(-90deg)' })
const ringTrackStyle = css({ fill: 'none', stroke: 'rgba(255, 255, 255, 0.28)' })
const ringValueStyle = css({ fill: 'none', stroke: '#ffffff', strokeLinecap: 'round' })
const ringLabelStyle = css({
  position: 'absolute',
  inset: 0,
  display: 'grid',
  placeItems: 'center',
  fontSize: '8px',
  fontWeight: 600,
  color: '#ffffff',
  fontVariantNumeric: 'tabular-nums',
})

export type CircularProgressProps = {
  fraction: number
  /** Kept for API compatibility — ignored, the ring is always determinate. */
  indeterminate?: boolean
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function CircularProgress(handle: Handle<CircularProgressProps>) {
  let valueEl: SVGCircleElement | null = null
  let labelEl: HTMLSpanElement | null = null
  let shown = 0
  let { circumference } = circularProgressStroke(0, RING_RADIUS)
  let controls: { stop: () => void } | null = null

  function animateTo(target: number) {
    if (!valueEl || target === shown) return
    controls?.stop()
    let from = shown
    let duration = prefersReducedMotion() ? 0 : 0.45
    controls = animate(from, target, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate(latest) {
        shown = latest
        valueEl?.setAttribute('stroke-dashoffset', String(circumference * (1 - latest)))
        if (labelEl) labelEl.textContent = `${Math.round(latest * 100)}`
      },
    })
  }

  handle.signal.addEventListener('abort', () => controls?.stop())

  return () => {
    let target = Number.isFinite(handle.props.fraction) ? Math.min(1, Math.max(0, handle.props.fraction)) : 0
    handle.queueTask(() => animateTo(target))
    return (
      <span style={{ position: 'relative', display: 'inline-block', width: `${RING_SIZE}px`, height: `${RING_SIZE}px` }}>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width={RING_SIZE}
          height={RING_SIZE}
          viewBox={`0 0 ${VIEW} ${VIEW}`}
          aria-hidden="true"
          mix={ringSvgStyle}
        >
          <circle cx={VIEW / 2} cy={VIEW / 2} r={RING_RADIUS} stroke-width="2.5" mix={ringTrackStyle} />
          <circle
            cx={VIEW / 2}
            cy={VIEW / 2}
            r={RING_RADIUS}
            stroke-width="2.5"
            stroke-dasharray={String(circumference)}
            stroke-dashoffset={String(circumference * (1 - shown))}
            mix={[ringValueStyle, ref((node) => { valueEl = node as SVGCircleElement })]}
          />
        </svg>
        <span aria-hidden="true" mix={[ringLabelStyle, ref((node) => { labelEl = node as HTMLSpanElement })]}>
          {Math.round(shown * 100)}
        </span>
      </span>
    )
  }
}
