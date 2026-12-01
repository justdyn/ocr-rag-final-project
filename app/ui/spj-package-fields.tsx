import { css, on } from 'remix/component'

import { routes } from '../routes.ts'
import { postAddKnowledgeFileJson } from '../utils/composer-knowledge-client.ts'
import { validateClientUpload } from '../utils/file-errors.ts'
import { postLibraryUpload } from '../utils/file-upload-client.ts'
import { spjReviewDownloadStyle } from './styles/spj/spj-review-styles.ts'

const details = {
  date: 'Tanggal SPBY',
  number: 'Nomor SPBY',
  payee: 'Kepada',
  purpose: 'Untuk pembayaran',
  receipt_reference: 'Rujukan kuitansi',
  invoice_reference: 'Rujukan nota',
  mak: 'Kegiatan / Output / MAK',
  code: 'Kode',
  tkdn: 'TKDN',
  bpp_name: 'Nama BPP',
  bpp_nip: 'NIP BPP',
  recipient_nip: 'NIP penerima',
  ppk_name: 'Nama PPK',
  ppk_nip: 'NIP PPK',
  program: 'Program studi',
  activity: 'Nama kegiatan',
} as const

export type SpjDetails = Partial<Record<keyof typeof details, string>>
export type SpjEvidence = { id: string; name: string; receipt_hint?: boolean }
export type SpjPhotoGroup = {
  date?: string
  program?: string
  vendor?: string
  store_photo?: string
  goods_photo?: string
}
export const photoSlots = [['store_photo', 'Foto Toko'], ['goods_photo', 'Foto Barang']] as const
export type SpjPhotoSlot = typeof photoSlots[number][0]

const gridStyle = css({
  containerType: 'inline-size',
  minWidth: 0,
  minInlineSize: 0,
  margin: 0,
  padding: '16px',
  border: '1px solid var(--home-border)',
  borderRadius: '16px',
  '& legend': { paddingInline: '8px', fontSize: '0.9375rem', fontWeight: 600 },
})

const sectionStyle = css({
  display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '20px', minWidth: 0,
  '& h2': { margin: 0, fontSize: '1.125rem', fontWeight: 650, lineHeight: 1.25 },
  '& > button': { justifySelf: 'start' },
})

const fieldsStyle = css({
  display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)',
  '@container (min-width: 448px)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
  gap: '20px 16px', alignItems: 'start',
  '& label': { display: 'grid', gap: '8px', minWidth: 0, fontSize: '0.875rem', fontWeight: 500 },
  '& input:not([type="file"]), & textarea': {
    width: '100%', boxSizing: 'border-box', minWidth: 0, minHeight: '44px', padding: '10px 12px',
    border: '1px solid var(--home-border-strong)', borderRadius: '10px',
    background: 'var(--home-bg)', color: 'var(--home-fg)', font: 'inherit',
    fontSize: '1rem', fontWeight: 400,
  },
  '& textarea': { resize: 'vertical' },
  '& [data-wide]': { gridColumn: '1 / -1' },
  '& > button': { justifySelf: 'start' },
  '& small': { fontSize: '0.8125rem', fontWeight: 400, color: 'var(--home-subtle)' },
  '& :focus-visible': { outline: '2px solid var(--home-fg)', outlineOffset: '2px' },
})

const photoStyle = css({
  display: 'grid', gap: '8px', minWidth: 0,
  '& a': {
    display: 'grid', gap: '8px', minWidth: 0, padding: '8px', borderRadius: '12px',
    border: '1px solid var(--home-border)', color: 'inherit', overflowWrap: 'anywhere',
  },
  '& img': {
    display: 'block', width: '100%', aspectRatio: '4 / 3', maxHeight: '192px', objectFit: 'contain',
    borderRadius: '8px', background: 'var(--home-surface)',
  },
})

const fileControlStyle = css({
  position: 'relative', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 10px',
  minHeight: '44px', padding: '6px 8px', borderRadius: '12px', boxSizing: 'border-box',
  border: '1px solid var(--home-border-strong)', background: 'var(--home-surface)',
  '& strong': {
    padding: '5px 12px', borderRadius: '9999px', background: 'var(--home-fg)',
    color: 'var(--home-bg)', fontWeight: 600,
  },
  '& input': { position: 'absolute', inset: 0, width: '100%', height: '100%', margin: 0, opacity: 0, cursor: 'pointer' },
  '& input:disabled': { cursor: 'default' },
  '&[data-disabled]': { opacity: 0.6 },
  '&:focus-within': { outline: '2px solid var(--home-fg)', outlineOffset: '2px' },
  '@media (hover: hover)': { '&:not([data-disabled]):hover': { borderColor: 'var(--home-fg)' } },
})

export function spjDetailsFromFields(fields: Record<string, unknown>): SpjDetails {
  return Object.fromEntries(
    Object.keys(details).map((key) => [key, typeof fields[key] === 'string' ? fields[key] : '']),
  )
}

type PackageProps = {
  evidence: SpjEvidence[]
  groups: SpjPhotoGroup[]
  notes?: Record<string, string>
  program?: string
  defaultVendor?: string
  onNote: (id: string, value: string, previousNoteId?: string) => void
  disabled: boolean
  canUpload: boolean
  onPhoto: (index: number, slot: SpjPhotoSlot, file: File) => void
  onGroups: (groups: SpjPhotoGroup[]) => void
  onGroup: (index: number, change: Partial<SpjPhotoGroup>) => void
}

export function matchPhotoRoles(groups: SpjPhotoGroup[], roles: Record<string, string>) {
  return groups.map((group) => ({
    ...group,
    store_photo: roles[group.store_photo ?? ''] === 'store_photo' ? group.store_photo : '',
    goods_photo: roles[group.goods_photo ?? ''] === 'goods_photo' ? group.goods_photo : '',
  }))
}

export async function attachSpjEvidence(file: File, knowledgeId: string) {
  const invalid = validateClientUpload(file)
  if (invalid) throw new Error(invalid)
  const upload = await postLibraryUpload(file).done
  if (!upload.ok) throw new Error(upload.error)
  const attachment = await postAddKnowledgeFileJson(knowledgeId, upload.file.id)
  if (!attachment.ok) throw new Error(attachment.error)
  return { id: upload.file.id, name: upload.file.filename }
}

export function spjPackageFields(props: PackageProps) {
  const { evidence, groups, disabled } = props
  const byId = new Map(evidence.map((row) => [row.id, row]))

  return (
    <section mix={sectionStyle} aria-labelledby="spj-documentation-heading">
      <h2 id="spj-documentation-heading">Surat Pertanggung Jawaban</h2>
      {groups.map((group, index) => {
        const noteId = group.store_photo || group.goods_photo
        function update(key: 'program' | 'vendor', value: string) {
          props.onGroup(index, { [key]: value })
        }
        return (
          <fieldset key={index} disabled={disabled} mix={gridStyle}>
            <legend>Bukti Lampiran {index + 1}</legend>
            <div mix={fieldsStyle}>
              <label>Nama Prodi
                <input value={group.program ?? props.program ?? ''} maxLength={1000}
                  mix={on('input', (event) => update('program', event.currentTarget.value))} />
              </label>
              <label>Nama Toko
                <input value={group.vendor ?? ''} maxLength={1000} placeholder={props.defaultVendor}
                  mix={on('input', (event) => update('vendor', event.currentTarget.value))} />
              </label>
              {photoSlots.map(([key, label]) => {
                const photo = byId.get(group[key] ?? '')
                return (
                  <div key={key} mix={photoStyle}>
                    <label>{label}
                      {props.canUpload ? <span mix={fileControlStyle} data-disabled={disabled ? '' : undefined}>
                        <strong>{photo ? 'Ganti foto' : 'Pilih foto'}</strong>
                        <small>PNG atau JPEG</small>
                        <input type="file" aria-label={`${photo ? 'Ganti' : 'Pilih'} ${label.toLowerCase()}`}
                          accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                          mix={on('change', (event) => {
                            const file = event.currentTarget.files?.item(0)
                            if (file) props.onPhoto(index, key, file)
                            event.currentTarget.value = ''
                          })} />
                      </span> : null}
                    </label>
                    {photo ? <a href={routes.files.content.href({ fileId: photo.id })} target="_blank" rel="noreferrer">
                      <img src={routes.files.content.href({ fileId: photo.id })} alt={`${label} untuk bukti ${index + 1}`} />
                      <bdi>{photo.name}</bdi>
                    </a> : !props.canUpload ? <small>Belum ada foto.</small> : null}
                  </div>
                )
              })}
              <label data-wide="">Keterangan
                <textarea rows={2} maxLength={1000} disabled={!noteId} value={props.notes?.[noteId ?? ''] ?? ''}
                  mix={on('input', (event) => {
                    if (noteId) props.onNote(noteId, event.currentTarget.value, group.goods_photo)
                  })} />
                {!noteId ? <small>Unggah foto untuk mengisi keterangan.</small> : null}
              </label>
              {!disabled && groups.length > 1
                ? <button data-wide="" type="button" mix={[spjReviewDownloadStyle,
                    on('click', () => props.onGroups(groups.filter((_, i) => i !== index)))]}>
                    Lepas baris {index + 1}
                  </button>
                : null}
            </div>
          </fieldset>
        )
      })}
      {props.canUpload ? <button type="button" disabled={disabled || groups.length >= 50}
        mix={[spjReviewDownloadStyle, on('click', () => props.onGroups([...groups, { program: '' }]))]}>
        Tambah Bukti Lampiran
      </button> : null}
    </section>
  )
}
