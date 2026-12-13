import { animate } from 'framer-motion/dom'
import { on, ref, type Handle, type RemixNode } from 'remix/component'
import { focusableWithin, restoreFocus, trapTab } from '../../utils/modal-focus.ts'
import { prefersReducedMotion } from '../../utils/motion.ts'
import { Button, IconButton } from './button.tsx'
import { Icon } from '../icons.tsx'
import { reveal } from './overlay.ts'

type Props = {
  id: string
  title: string
  trigger?: string
  opener?: HTMLElement | null
  onClose?: () => void
  wide?: boolean
  variant?: 'input' | 'login' | 'brand'
  layout?: 'search' | 'settings'
  children: RemixNode
  initialFocusId?: string
  actions?: RemixNode
  closeLabel?: string
  headerClose?: boolean
}

export function Dialog(handle: Handle<Props>) {
  let dialog: HTMLDialogElement
  let opener: HTMLElement | null = null
  let previousOverflow: string | undefined
  let motion: AbortController | undefined
  let closing = false

  function dismiss() {
    if (!dialog?.open || closing) return
    if (prefersReducedMotion()) return dialog.close()
    closing = true
    dialog.dataset.closing = 'true'
    motion?.abort()
    let exitTransform = window.matchMedia('(min-width: 768px)').matches
      ? 'translateY(8px) scale(0.98)' : 'translateY(100%)'
    let duration = Number.parseFloat(getComputedStyle(dialog).getPropertyValue('--motion-fast')) / 1000
    let animation = animate(dialog, { opacity: 0, transform: exitTransform }, {
      duration, ease: [0.22, 1, 0.36, 1],
    })
    void animation.then(() => {
      dialog.style.removeProperty('opacity')
      dialog.style.removeProperty('transform')
      closing = false
      if (dialog.open) dialog.close()
    }, () => {})
  }

  function show(trigger: HTMLElement | null) {
    if (dialog?.open || typeof dialog?.showModal !== 'function') return
    opener = trigger
    dialog.showModal()
    previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    let id = handle.props.initialFocusId
    let initialFocus = id ? dialog.ownerDocument.getElementById(id) : null
    if (initialFocus && dialog.contains(initialFocus)) initialFocus.focus()
    else focusableWithin(dialog)[0]?.focus()
    motion = new AbortController()
    reveal(dialog, window.matchMedia('(min-width: 768px)').matches ? 'dialog' : 'sheet', motion.signal)
  }

  function reset() {
    motion?.abort()
    if (previousOverflow !== undefined) {
      document.body.style.overflow = previousOverflow
      previousOverflow = undefined
    }
    restoreFocus(opener)
    opener = null
  }

  if (!handle.props.trigger) {
    handle.queueTask(signal => { if (!signal.aborted) show(handle.props.opener ?? null) })
  }

  return () => {
    let { id, title, trigger, variant = 'input', layout, children, actions, wide } = handle.props
    let { closeLabel, headerClose } = handle.props
    let searchLayout = layout === 'search'
    let settingsLayout = layout === 'settings'
    return <>
      {trigger ? <Button variant="outline" onClick={event => show(event.currentTarget as HTMLElement)}>{trigger}</Button> : null}
      <dialog id={id} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} data-variant={variant} data-layout={layout} data-lenis-prevent=""
        className={`fixed inset-x-0 top-auto bottom-0 m-0 max-h-[85dvh] w-full max-w-none overflow-auto overscroll-contain rounded-t-oai-3xl border border-oai-border bg-oai-bg-primary text-oai-text-primary shadow-oai-01 backdrop:bg-black/50 md:inset-0 md:m-auto ${searchLayout || settingsLayout ? '' : 'md:h-fit'} md:rounded-oai-3xl ${settingsLayout ? '' : wide ? 'md:w-[min(90vw,44rem)]' : 'md:w-[min(90vw,32rem)]'} ${searchLayout ? 'h-[min(28.75rem,85dvh)] overflow-hidden! md:h-[min(28.75rem,82dvh)] md:w-[min(90vw,45rem)]' : ''} ${settingsLayout ? 'h-[min(572.5px,85dvh)] overflow-hidden! md:w-[680px]' : ''} ${variant === 'brand' ? 'border-t-4 border-t-oai-black-primary' : ''}`}
        mix={[ref((node, signal) => {
          dialog = node
          signal.addEventListener('abort', reset, { once: true })
        }), on('cancel', event => { event.preventDefault(); dismiss() }), on('close', () => {
          delete dialog.dataset.closing
          reset()
          closing = false
          handle.props.onClose?.()
        }), on('keydown', event => trapTab(event, dialog)), on('click', event => {
          if (event.target !== dialog) return
          let bounds = dialog.getBoundingClientRect()
          if (event.clientX < bounds.left || event.clientX > bounds.right ||
              event.clientY < bounds.top || event.clientY > bounds.bottom) dismiss()
        })]}>
        {(searchLayout || settingsLayout) ? <IconButton variant="ghost" size="md" aria-label="Close dialog"
          className={`absolute top-oai-4 z-10 grid size-8 place-items-center p-0 ${searchLayout ? 'end-[15px] top-[13px]! size-9!' : 'start-[9px] top-[11px]! size-9!'}`}
          icon={<Icon name="X" size={20} />} mix={on('click', dismiss)} /> : null}
        {headerClose && <IconButton variant="ghost" aria-label={closeLabel ?? "Close dialog"} className="absolute end-oai-4 top-oai-4" icon={<Icon name="X" size={20} />} onClick={dismiss} />}
        <div className={`grid gap-oai-8 ${searchLayout ? 'h-full min-h-0 grid-rows-[minmax(0,1fr)]' : settingsLayout ? 'h-full min-h-0 grid-rows-[minmax(0,1fr)]' : 'p-oai-12'}`}>
          <h2 id={`${id}-title`} className={searchLayout || settingsLayout ? 'sr-only' : 'text-oai-web-heading-2'}>{title}</h2>
          {children}
        </div>
        {searchLayout || settingsLayout || headerClose ? null : <footer className="sticky bottom-0 flex flex-wrap justify-end gap-oai-4 border-t border-oai-border bg-oai-bg-primary p-oai-8">
          <Button variant="ghost" onClick={dismiss}>Close</Button>
          {actions}
        </footer>}
      </dialog>
    </>
  }
}
