import { on, ref, type Handle } from 'remix/component'
import { Icon } from '../icons.tsx'
import { IconButton, focusOutline } from './button.tsx'

export function PhotoUpload(handle: Handle<{
  id: string
  label: string
  disabled: boolean
  photo?: { name: string; url: string }
  upload: (file: File, progress: (value: number) => void) => Promise<void>
  remove: (trigger: HTMLElement) => void
  'aria-invalid'?: true
  'aria-describedby'?: string
}>) {
  let input: HTMLInputElement
  let pending: { url: string; progress: number } | null = null
  let dragging = false
  const drag = (value: boolean) => { if (dragging !== value) { dragging = value; handle.update() } }
  async function submit(file: File) {
    if (pending || handle.props.disabled) return
    const upload = { url: URL.createObjectURL(file), progress: 0 }
    pending = upload
    handle.update()
    try {
      await handle.props.upload(file, (value) => {
        upload.progress = value
        if (!handle.signal.aborted) handle.update()
      })
    } finally {
      URL.revokeObjectURL(upload.url)
      pending = null
      if (!handle.signal.aborted) handle.update()
    }
  }
  return () => {
    const { id, label, disabled, photo, upload: _upload, remove, ...aria } = handle.props
    return <div className="grid gap-2">
      <label for={id} className="text-sm font-medium">{label}</label>
      {photo ? <div className="flex min-h-24 items-center gap-3 rounded-oai-md bg-oai-bg-secondary p-2">
        <img className="size-16 rounded-oai-md object-cover" src={photo.url} alt="" width="64" height="64" />
        <span className="min-w-0 flex-1 break-all text-sm">{photo.name}</span>
        <IconButton variant="ghost" size="lg" disabled={disabled} className="text-oai-danger hover:bg-oai-danger/10 hover:text-oai-danger"
          aria-label={`Hapus ${label.toLowerCase()}`} icon={<Icon name="X" size={20} />}
          onClick={(event) => remove(event.currentTarget as HTMLElement)} />
      </div> : <>
        <input type="file" hidden accept="image/png,image/jpeg" aria-label={`Pilih foto — ${label}`} disabled={disabled}
          mix={[ref((node) => { input = node as HTMLInputElement }), on('change', (event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file && !disabled) void submit(file)
          })]} />
        <button id={id} type="button" disabled={disabled} {...aria} data-photo-dropzone={id} data-dragging={dragging ? '' : undefined} aria-label={`Unggah ${label.toLowerCase()}`}
          className={`grid min-h-24 cursor-pointer place-content-center justify-items-center gap-1 rounded-oai-md border border-dashed border-oai-control-border p-3 text-sm hover:bg-oai-bg-secondary data-[dragging]:border-solid data-[dragging]:bg-oai-bg-secondary disabled:opacity-50 ${focusOutline}`}
          mix={[on('click', () => input.click()), on('dragenter', () => drag(true)),
            on('dragover', (event) => { event.preventDefault(); drag(true) }), on('dragleave', () => drag(false)),
            on('drop', (event) => {
              event.preventDefault()
              drag(false)
              const file = event.dataTransfer?.files[0]
              if (file && !disabled) void submit(file)
            }), on('paste', (event) => {
              const file = event.clipboardData?.files[0]
              if (file && !disabled) { event.preventDefault(); void submit(file) }
            })]}>
          {pending ? <>
            <img src={pending.url} alt="" width="48" height="48" className="size-12 rounded-oai-md object-cover" />
            <span>Mengunggah foto…</span>
            <progress aria-label={`Progres unggah ${label.toLowerCase()}`} max={1} value={pending.progress} className="w-24" />
          </> : <>
            <Icon name="ArrowUp" size={20} />
            <strong>Unggah foto</strong>
            <span className="text-oai-text-secondary">Seret atau tempel foto di sini</span>
          </>}
        </button>
      </>}
    </div>
  }
}
