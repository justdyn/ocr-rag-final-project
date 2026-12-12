import { on, ref, type Handle } from 'remix/component'
import { clampSidebarWidth, SIDEBAR, sidebarDragPref, sidebarLimit, type SidebarPref } from '../../utils/sidebar-pref.ts'
import { focusRing } from '../primitives/button.tsx'

type Props = { pref: SidebarPref; commit: (pref: SidebarPref) => void }

export function SidebarResize(handle: Handle<Props>) {
  let frame = 0
  let drag: {
    id: number
    shell: HTMLElement
    left: number
    limit: number
    start: SidebarPref
    next: SidebarPref
  } | undefined

  function paint(shell: HTMLElement, pref: SidebarPref) {
    shell.style.setProperty('--sidebar-w', (pref.collapsed ? SIDEBAR.rail : pref.width) + 'px')
  }

  function finish(cancelled: boolean) {
    if (!drag) return
    cancelAnimationFrame(frame)
    frame = 0
    const { shell, start, next } = drag
    drag = undefined
    shell.ownerDocument.documentElement.removeAttribute('data-sidebar-dragging')
    if (cancelled) paint(shell, start)
    else handle.props.commit(next)
  }

  return () => {
    const { pref, commit } = handle.props
    const width = pref.collapsed ? SIDEBAR.rail : pref.width
    return <div role="separator" aria-label="Resize sidebar" aria-orientation="vertical"
      aria-valuemin={SIDEBAR.rail} aria-valuemax={SIDEBAR.max} aria-valuenow={width}
      aria-valuetext={pref.collapsed ? 'Sidebar collapsed' : `Sidebar width ${width} pixels`} tabIndex={0}
      className={`group/resize absolute inset-y-0 -end-[3px] z-20 hidden w-[6px] touch-none cursor-col-resize items-stretch justify-center md:flex ${focusRing}`}
      mix={[
        ref((node, signal) => {
          if (typeof ResizeObserver === 'undefined') return
          const track = node.parentElement!
          const observer = new ResizeObserver(([entry]) => {
            const measured = Math.round(entry.contentRect.width)
            if (!measured) return
            const split = Boolean(track.parentElement?.querySelector('[data-reviewer="split"]'))
            node.setAttribute('aria-valuemax', String(sidebarLimit(window.innerWidth, split)))
            node.setAttribute('aria-valuenow', String(measured))
            node.setAttribute('aria-valuetext', measured === SIDEBAR.rail ? 'Sidebar collapsed' : `Sidebar width ${measured} pixels`)
          })
          observer.observe(track)
          signal.addEventListener('abort', () => { observer.disconnect(); finish(true) }, { once: true })
        }),
        on<HTMLElement, 'pointerdown'>('pointerdown', event => {
          if (event.button !== 0 || drag) return
          const node = event.currentTarget
          const shell = node.closest<HTMLElement>('[data-shell]')!
          const { left, width: shellWidth } = shell.getBoundingClientRect()
          const limit = sidebarLimit(shellWidth, Boolean(shell.querySelector('[data-reviewer="split"]')))
          node.setPointerCapture(event.pointerId)
          drag = { id: event.pointerId, shell, left, limit, start: pref, next: pref }
          shell.ownerDocument.documentElement.setAttribute('data-sidebar-dragging', '')
        }),
        on<HTMLElement, 'pointermove'>('pointermove', event => {
          if (drag?.id !== event.pointerId) return
          drag.next = sidebarDragPref(drag.start, event.clientX - drag.left, drag.limit)
          if (!frame) frame = requestAnimationFrame(() => {
            frame = 0
            if (drag) paint(drag.shell, drag.next)
          })
        }),
        on<HTMLElement, 'pointerup'>('pointerup', event => { if (drag?.id === event.pointerId) finish(false) }),
        on<HTMLElement, 'pointercancel'>('pointercancel', event => { if (drag?.id === event.pointerId) finish(true) }),
        on<HTMLElement, 'lostpointercapture'>('lostpointercapture', event => { if (drag?.id === event.pointerId) finish(true) }),
        on('dblclick', () => commit({ width: SIDEBAR.def, collapsed: false })),
        on<HTMLElement, 'keydown'>('keydown', event => {
          const key = event.key
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter'].includes(key)) return
          event.preventDefault()
          if (key === 'Enter') { commit({ ...pref, collapsed: !pref.collapsed }); return }
          const shell = event.currentTarget.closest<HTMLElement>('[data-shell]')!
          const limit = sidebarLimit(shell.clientWidth, Boolean(shell.querySelector('[data-reviewer="split"]')))
          const delta = (event.shiftKey ? 64 : 16) * (key === 'ArrowRight' ? 1 : -1)
          const width = key === 'Home' ? SIDEBAR.min : key === 'End' ? limit
            : clampSidebarWidth(Number(event.currentTarget.getAttribute('aria-valuenow')) + delta, limit)
          commit({ width, collapsed: false })
        }),
      ]}>
      <span aria-hidden="true" className="pointer-events-none w-0.5 bg-transparent group-hover/resize:bg-oai-border-heavy group-focus-visible/resize:bg-oai-border-heavy" data-sidebar-resize-line="" />
    </div>
  }
}
