import { on } from 'remix/component'
import { stepHeadingClass } from './spj-wizard-nav.tsx'
import { routes } from '../routes.ts'
import { canAssignPhotoRole, type SpjEvidence, type SpjPhotoGroup, type SpjPhotoSlot } from '../utils/spj-photo-roles.ts'
import { Icon } from './icons.tsx'
import { Button, focusOutline } from './primitives/button.tsx'
import { PhotoUpload } from './primitives/photo-upload.tsx'
import { Textarea } from './primitives/form-controls.tsx'
import { spjInlineError } from './spj-wizard-store.tsx'

type Photos = {
  groups: SpjPhotoGroup[]
  evidence: SpjEvidence[]
  notes: Record<string, string>
  uploading: boolean
  canUpload: boolean
  storeCount: number
  errors: Record<string, string>
  invalidProps: (id: string) => { 'aria-invalid'?: true; 'aria-describedby'?: string }
  add: (store: number) => void
  remove: (index: number, trigger: HTMLElement, slot?: SpjPhotoSlot) => void
  uploadPhoto: (file: File, index: number, slot: SpjPhotoSlot, progress: (fraction: number) => void) => Promise<void>
  update: () => void
}

export function spjWizardPhotos(props: Photos) {
  return <section data-wizard-motion="" aria-labelledby="spj-stepper-photos">
    <h3 id="spj-stepper-photos" data-step-heading="" tabIndex={-1} className={stepHeadingClass}>Foto & keterangan</h3>
    <p className="mb-6 text-oai-text-secondary">Unggah foto toko dan barang. Tambahkan keterangan jika diperlukan.</p>
    <p role="status" className="text-sm">{props.uploading ? 'Mengunggah foto…' : ''}</p>
    <div className="grid gap-6">
      {Array.from({ length: props.storeCount }, (_, storeIndex) => {
        const entries = props.groups.map((group, index) => ({ group, index }))
          .filter(({ group }) => group.spby_index === storeIndex)
        const store = entries[0]?.group
        if (!store) return null
        return <section key={storeIndex} className="grid gap-4">
          <h4 className="break-words font-semibold">{store.vendor || `Toko ${storeIndex + 1}`}</h4>
          {entries.map(({ group, index }, position) => {
            const noteId = group.store_photo || group.goods_photo
            return <section key={index} className="grid min-w-0 gap-4 rounded-oai-lg border border-oai-border-light p-4 sm:p-6">
              <header className="flex flex-wrap items-center justify-between gap-2">
                <h5 className="font-semibold">Foto & keterangan {position + 1}</h5>
                {entries.length > 1 ? <button type="button" disabled={props.uploading}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-oai-md px-3 text-oai-danger hover:bg-oai-danger/10 hover:text-oai-danger hover:underline ${focusOutline}`}
                  mix={on('click', (event) => props.remove(index, event.currentTarget))}>
                  <Icon name="Trash" size={16} /> Hapus
                </button> : null}
              </header>
              <div className="grid gap-4 sm:grid-cols-2">
                {(['store_photo', 'goods_photo'] as const).map((slot) => {
                  const id = `spj-photo-${index}-${slot}`
                  const label = slot === 'store_photo' ? 'Foto toko' : 'Foto barang'
                  const photo = props.evidence.find((file) => file.id === group[slot] && canAssignPhotoRole(file, slot))
                  return <div key={slot} className="min-w-0">
                    <PhotoUpload id={id} label={label} disabled={!props.canUpload} {...props.invalidProps(id)}
                      photo={photo && { name: photo.name, url: routes.files.content.href({ fileId: photo.id }) }}
                      upload={(file, progress) => props.uploadPhoto(file, index, slot, progress)}
                      remove={(trigger) => props.remove(index, trigger, slot)} />
                    {spjInlineError(id, props.errors[id])}
                  </div>
                })}
              </div>
              <label className="grid gap-2 text-sm font-medium">Keterangan
                <Textarea id={`spj-note-${index}`} rows={2} maxLength={1000} disabled={!noteId}
                  value={props.notes[noteId ?? ''] ?? ''} mix={on('input', (event) => {
                    if (noteId) props.notes[noteId] = event.currentTarget.value
                    props.update()
                  })} />
                {!noteId ? <small className="text-oai-text-secondary">Unggah foto untuk mengisi keterangan.</small> : null}
              </label>
            </section>
          })}
          <div><Button size="lg" variant="outline" disabled={props.uploading || props.groups.length >= 50}
            iconLeft={<Icon name="PlusComposer" size={16} />} onClick={() => props.add(storeIndex)}
            mix={on('focus', (event) => { event.currentTarget.id = `spj-add-photo-${storeIndex}` })}>Tambah foto & keterangan</Button></div>
        </section>
      })}
    </div>
  </section>
}
