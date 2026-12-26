import { trapTab } from '../utils/modal-focus.ts'
import { wizardSteps } from './spj-wizard-nav.tsx'
import { wizardMotion } from './spj-wizard-motion.ts'

export function blanksHint(step: number, blanks: number) {
  return blanks ? `${blanks} isian di ${wizardSteps[step - 1]} belum lengkap` : ''
}

// Runs after the new step renders: reset scroll, focus the heading, slide the panel and progress bar.
export function revealStep(dialog: HTMLElement | null, from: number, target: number) {
  const body = dialog?.querySelector<HTMLElement>('[data-spj-body]')
  if (!body) return
  body.scrollTop = 0
  const heading = body.querySelector<HTMLElement>('[data-step-heading]')
  heading?.focus({ preventScroll: true })
  const panel = heading?.parentElement
  if (panel) wizardMotion(panel, { opacity: ['0', '1'], transform: [`translateX(${target > from ? 10 : -10}px)`, 'none'] })
  const progress = dialog?.querySelector<HTMLElement>('[data-spj-progress]')
  if (progress) wizardMotion(progress, { transform: [`scaleX(${from / target})`, 'none'] })
}

export function wizardKeydown(ctx: {
  open: () => boolean
  confirming: () => boolean
  confirmingClose: () => boolean
  cancelClose: () => void
  requestClose: () => void
  dialog: () => HTMLElement | null
}) {
  return (event: KeyboardEvent) => {
    if (!ctx.open()) return
    if (event.key === 'Escape') {
      event.preventDefault()
      if (ctx.confirming()) return
      if (ctx.confirmingClose()) ctx.cancelClose()
      else ctx.requestClose()
      return
    }
    const dialog = ctx.dialog()
    if (dialog && (event.shiftKey || !document.activeElement?.hasAttribute('data-step-heading'))) trapTab(event, dialog)
  }
}
