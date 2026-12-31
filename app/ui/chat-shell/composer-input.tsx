import { animate } from 'framer-motion/dom'
import { on, ref, type Handle, type RemixNode } from 'remix/component'

import { SHELL_COPY } from '../../utils/chat-shell-copy.ts'
import { prefersReducedMotion, pressFeedback, runSprings, springTiming } from '../../utils/motion.ts'
import { Icon } from '../icons.tsx'
import {
  composerActionPillStyle,
  composerActionsStyle,
  composerIconBtnStyle,
  composerInputStyle,
  composerMeasureStyle,
  composerPillStyle,
  sendButtonStyle,
} from '../styles/chat-shell/composer-styles.ts'

type Props = {
  draft: string
  streaming: boolean
  uploading: boolean
  uploadPending: boolean
  canSend?: boolean
  attachments: RemixNode
  onInput: (value: string) => void
  onAttach: () => void
  onSend: () => void
  onSpjDraft?: (opener: HTMLButtonElement) => void
  spjDraftLoading: boolean
}

const MULTILINE_SPRING = springTiming({ stiffness: 260, damping: 32.2 })

export function ComposerInput(handle: Handle<Props>) {
  let form: HTMLFormElement | undefined
  let meter: HTMLTextAreaElement | undefined
  let dock: HTMLElement | null | undefined
  let frame: number | undefined
  let beforeSend: number | undefined
  let transition: ReturnType<typeof animate> | undefined
  let rest: { multiline: boolean; height: number; top: number; left: number } | undefined
  let stopMorph = () => {}

  function measure() {
    if (frame !== undefined || !form || !meter || typeof requestAnimationFrame === 'undefined') return
    frame = requestAnimationFrame(() => {
      frame = undefined
      if (!form || !meter) return
      let multiline = Boolean(handle.props.attachments) ||
        meter.value.includes('\n') || meter.scrollHeight > 24
      if (form.dataset.multiline !== String(multiline)) form.dataset.multiline = String(multiline)
      morph(multiline)
    })
  }

  /** FLIP: the box takes its new size at once, then the surface and text spring from where they were. */
  function morph(multiline: boolean) {
    let surface = form?.querySelector<HTMLElement>('[data-glass-surface]')
    let field = form?.querySelector<HTMLElement>('textarea[name="message"]')
    if (!form || !surface || !field) return
    let was = rest
    let now = rest = { multiline, height: form.offsetHeight, top: field.offsetTop, left: field.offsetLeft }
    if (!was?.height || !now.height || was.multiline === multiline) return
    // A morph interrupted midway starts from what is on screen.
    let shown = (node: HTMLElement) => typeof DOMMatrixReadOnly === 'undefined'
      ? { d: 1, e: 0, f: 0 } : new DOMMatrixReadOnly(getComputedStyle(node).transform)
    let { d } = shown(surface)
    let { e, f } = shown(field)
    stopMorph()
    stopMorph = runSprings([
      [surface, { transform: [`scaleY(${was.height * d / now.height})`, 'scaleY(1)'] }],
      [field, { transform: [
        `translate(${was.left - now.left + e}px, ${was.top - was.height - (now.top - now.height) + f}px)`,
        'translate(0px, 0px)',
      ] }],
    ], MULTILINE_SPRING)
  }

  function bind(node: HTMLFormElement) {
    if (form === node) return
    form = node
    dock = node.closest<HTMLElement>('[data-composer-dock]')
    let resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    resize?.observe(node)
    let viewport = window.visualViewport
    function dockAboveKeyboard() {
      if (!dock || !viewport) return
      dock.style.setProperty('--composer-keyboard-offset',
        `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`)
    }
    viewport?.addEventListener('resize', dockAboveKeyboard, { signal: handle.signal })
    viewport?.addEventListener('scroll', dockAboveKeyboard, { signal: handle.signal })
    dockAboveKeyboard()

    let observer = new MutationObserver(() => {
      if (beforeSend === undefined || dock?.dataset.empty !== 'false') return
      let offset = beforeSend - dock.getBoundingClientRect().top
      beforeSend = undefined
      if (offset && !prefersReducedMotion()) {
        transition?.stop()
        transition = animate(dock, { y: [offset, 0] }, { duration: 0.22, ease: 'easeOut' })
      }
    })
    if (dock) observer.observe(dock, { attributes: true, attributeFilter: ['data-empty'] })
    handle.signal.addEventListener('abort', () => {
      resize?.disconnect()
      observer.disconnect()
      transition?.stop()
      stopMorph()
      if (frame !== undefined) cancelAnimationFrame(frame)
      dock?.style.removeProperty('--composer-keyboard-offset')
    }, { once: true })
  }

  return () => {
    let props = handle.props
    let disabled = props.streaming || !(props.canSend ?? (!props.uploadPending && props.draft.trim()))
    measure()
    return (
      <form
        data-composer=""
        data-multiline={props.attachments || props.draft.includes('\n') ? 'true' : 'false'}
        mix={[
          composerPillStyle,
          ref(bind),
          on('submit', (event) => {
            event.preventDefault()
            if (disabled) return
            beforeSend = dock?.dataset.empty === 'true' ? dock.getBoundingClientRect().top : undefined
            props.onSend()
          }),
        ]}
      >
        <span aria-hidden="true" data-glass-surface="" className="oai-glass" />
        {props.attachments ? <div data-composer-attachments="">{props.attachments}</div> : null}
        <button type="button" aria-label={SHELL_COPY.attachFile} disabled={props.uploading}
          mix={[composerIconBtnStyle, on('click', props.onAttach)]}>
          <Icon name="PlusComposer" />
        </button>
        <textarea
          required
          aria-label="Message"
          name="message"
          rows={1}
          disabled={props.streaming}
          placeholder={SHELL_COPY.composerPlaceholder}
          value={props.draft}
          data-lenis-prevent=""
          mix={[
            composerInputStyle,
            on('input', (event) => {
              if (meter) meter.value = event.currentTarget.value
              props.onInput(event.currentTarget.value)
              measure()
            }),
            on('keydown', (event) => {
              if (event.key !== 'Enter' || event.shiftKey || event.isComposing ||
                window.matchMedia?.('(pointer: coarse)').matches) return
              event.preventDefault()
              if (!disabled) form?.requestSubmit()
            }),
          ]}
        />
        <div mix={composerActionsStyle}>
          {props.onSpjDraft ? (
            <button type="button" disabled={props.spjDraftLoading}
              mix={[composerActionPillStyle, on('click', (event) => props.onSpjDraft?.(event.currentTarget))]}>
              {props.spjDraftLoading ? 'Creating…' : SHELL_COPY.spjDraftAction}
            </button>
          ) : null}
          <button type="submit" aria-label="Send message" disabled={disabled}
            mix={[sendButtonStyle, pressFeedback()]}>
            <Icon name="ArrowUp" />
          </button>
        </div>
        <textarea aria-hidden="true" tabIndex={-1} rows={1} value={props.draft}
          mix={[composerMeasureStyle, ref((node) => { meter = node; measure() })]} />
      </form>
    )
  }
}
