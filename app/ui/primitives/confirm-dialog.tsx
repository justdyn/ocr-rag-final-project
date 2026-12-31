import { on, ref, type Handle } from 'remix/component'
import { trapTab } from '../../utils/modal-focus.ts'
import { Alert } from './alert.tsx'
import { Button } from './button.tsx'

export function ConfirmDialog(handle: Handle<{
  title: string
  description: string
  /** Runs after the dialog closes and focus is back on the trigger. */
  confirm?: () => void
  /** Optional request run before closing: the dialog stays open while it is pending and shows its error. */
  submit?: () => Promise<void>
  trigger: HTMLElement
  dismiss: () => void
  cancelLabel?: string
  confirmLabel?: string
}>) {
  let dialog: HTMLDialogElement
  let pending = false
  let error: string | null = null
  return () => {
    const { title, description, confirm, submit, trigger, dismiss, cancelLabel = 'Batal', confirmLabel = 'Hapus' } = handle.props
    function finish(accepted: boolean) {
      if (pending) return
      dialog.close()
      trigger.focus()
      dismiss()
      if (accepted) confirm?.()
    }
    async function accept() {
      if (!submit) return finish(true)
      pending = true
      error = null
      handle.update()
      try {
        await submit()
        pending = false
        finish(true)
      } catch (failure) {
        pending = false
        error = failure instanceof Error ? failure.message : String(failure)
        handle.update()
      }
    }
    return <dialog aria-label={title} aria-describedby="spj-confirm-description"
      className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-oai-lg bg-oai-bg-primary p-oai-8 text-oai-text-primary backdrop:bg-black/45 sm:shadow-oai-01"
      mix={[ref((node) => {
        dialog = node as HTMLDialogElement
        if (!dialog.open) dialog.showModal()
        dialog.querySelector('button')?.focus()
      }), on('cancel', (event) => { event.preventDefault(); finish(false) }),
      on('keydown', (event) => { event.stopPropagation(); trapTab(event, dialog) })]}>
      <h2 className="text-oai-web-heading-2 font-semibold">{title}</h2>
      <p id="spj-confirm-description" className="mt-2 text-oai-text-secondary">{description}</p>
      {error ? <div className="mt-4"><Alert tone="error" title={error} /></div> : null}
      <div className="mt-6 flex justify-end gap-3">
        <Button size="lg" variant="outline" disabled={pending} onClick={() => finish(false)}>{cancelLabel}</Button>
        <Button size="lg" variant="danger" loading={pending} onClick={() => void accept()}>{confirmLabel}</Button>
      </div>
    </dialog>
  }
}
