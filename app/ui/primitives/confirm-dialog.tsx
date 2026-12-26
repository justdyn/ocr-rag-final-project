import { on, ref, type Handle } from 'remix/component'
import { trapTab } from '../../utils/modal-focus.ts'
import { Button } from './button.tsx'

export function ConfirmDialog(handle: Handle<{
  title: string
  description: string
  confirm: () => void
  trigger: HTMLElement
  dismiss: () => void
}>) {
  let dialog: HTMLDialogElement
  return () => {
    const { title, description, confirm, trigger, dismiss } = handle.props
    function finish(accepted: boolean) {
      dialog.close()
      trigger.focus()
      dismiss()
      if (accepted) confirm()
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
      <div className="mt-6 flex justify-end gap-3">
        <Button size="lg" variant="outline" onClick={() => finish(false)}>Batal</Button>
        <Button size="lg" variant="danger" onClick={() => finish(true)}>Hapus</Button>
      </div>
    </dialog>
  }
}
