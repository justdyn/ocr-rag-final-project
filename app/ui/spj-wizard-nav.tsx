import { on } from 'remix/component'
import { Button, focusOutline } from './primitives/button.tsx'
import { PrimitiveIcon } from './icons.tsx'
import { spjDraftFooterStyle } from './styles/spj/spj-draft-stepper-styles.ts'
import { lockScroll } from '../utils/modal-focus.ts'

export const wizardSteps = ['Konteks', 'SPBY per toko', 'Foto & keterangan', 'Tinjau']

export function activateWizard(overlay: HTMLElement, dialog: HTMLElement) {
  const release = lockScroll()
  const siblings = Array.from(overlay.parentElement?.children ?? [])
    .filter((element): element is HTMLElement => element instanceof HTMLElement && element !== overlay)
  const previous = siblings.map((element) => element.inert)
  siblings.forEach((element) => { element.inert = true })
  overlay.setAttribute('data-open', 'true')
  dialog.querySelector<HTMLElement>('[data-step-heading]')?.focus()
  return () => {
    release()
    siblings.forEach((element, index) => { element.inert = previous[index] })
  }
}

// Programmatic focus lands here after every step change; the ring stays on the text, not the row.
export const stepHeadingClass = 'w-fit rounded-oai-sm ' + focusOutline

export function spjWizardNav(step: number, busy: boolean, incomplete: number[], go: (step: number) => void) {
  return <nav aria-label="Langkah draft SPJ" className="shrink-0 border-b border-oai-border-light px-oai-8 py-oai-4">
    <ol className="grid grid-cols-4 gap-oai-2">
      {wizardSteps.map((label, index) => {
        const number = index + 1
        const state = number < step ? 'completed' : number === step ? 'current' : 'upcoming'
        const warn = incomplete.includes(number)
        return <li key={number} data-state={state} className="min-w-0">
          <button type="button" data-step={number} disabled={busy} aria-current={state === 'current' ? 'step' : undefined}
            aria-label={warn ? `${label}, belum lengkap` : label} mix={on('click', () => { if (number !== step) go(number) })}
            className={'flex min-h-11 w-full min-w-0 items-center justify-center gap-oai-2 rounded-oai-md px-oai-4 py-oai-2 text-oai-web-body-sm sm:justify-start sm:text-left ' +
              focusOutline + (state === 'current' ? ' bg-oai-bg-secondary font-semibold' :
                ' hover:bg-oai-bg-secondary' + (state === 'upcoming' ? ' text-oai-text-secondary' : ''))}>
            <span className="truncate"><span>{number}</span><span className="hidden sm:inline">. {label}</span></span>
            {warn ? <span aria-hidden="true" data-step-warning="" className="size-2 shrink-0 rounded-oai-full bg-oai-warning" /> : null}
          </button>
        </li>
      })}
    </ol>
    <p className="mt-oai-2 text-oai-web-caption text-oai-text-secondary sm:hidden">Langkah {step} dari 4: {wizardSteps[step - 1]}</p>
    <div aria-hidden="true" className="mt-oai-2 h-1 overflow-hidden rounded-oai-full bg-oai-bg-tertiary">
      <div data-spj-progress="" data-wizard-motion="" className="h-full origin-left bg-oai-text-primary"
        style={{ width: `${step * 25}%` }} />
    </div>
  </nav>
}

export function wizardFooter({ step, busy, total, savedStatus, hint, previous, next, generate, saveDraft, locked, close }: {
  step: number; busy: boolean; total: string; savedStatus: string; hint: string
  previous: () => void; next: () => void; generate: () => Promise<void>; saveDraft: () => Promise<void>
  locked: boolean; close: () => void
}) {
  if (locked) return <footer mix={spjDraftFooterStyle}>
    <div className="ml-auto"><Button size="lg" variant="primary" onClick={close}>Tutup</Button></div>
  </footer>
  return <footer mix={spjDraftFooterStyle}>
    <Button size="lg" variant="outline" disabled={step === 1 || busy} onClick={previous}>Kembali</Button>
    <Button size="lg" variant="ghost" disabled={busy} onClick={() => { void saveDraft() }}>Simpan</Button>
    <div className="ml-auto flex min-w-0 items-center gap-2">
      <div className="grid min-w-0 justify-items-end text-right text-oai-web-caption" aria-live="polite">
        {step === 2 ? <strong className="tabular-nums">Total {total}</strong> : null}
        {savedStatus ? <span className="inline-flex items-center gap-1 text-oai-success"><PrimitiveIcon name="Check" size={16} />{savedStatus}</span> : null}
        {hint ? <span className="inline-flex items-center gap-1 text-oai-warning"><PrimitiveIcon name="Warning" size={16} />{hint}</span> : null}
      </div>
      {step < 4 ? <Button size="lg" variant="primary" disabled={busy} onClick={next}>Lanjut</Button> :
        <Button size="lg" variant="primary" loading={busy} onClick={() => { void generate() }}>Buat draft</Button>}
    </div>
  </footer>
}
