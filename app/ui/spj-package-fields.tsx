import { css, on } from 'remix/component'

import { routes } from '../routes.ts'
import { postAddKnowledgeFileJson } from '../utils/composer-knowledge-client.ts'
import { ACCEPTED_UPLOAD_ACCEPT, validateClientUpload } from '../utils/file-errors.ts'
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
const evidenceRoles = [
  ['', 'Belum diklasifikasi'], ['receipt', 'Nota/kuitansi'],
  ['store_photo', 'Foto toko'], ['goods_photo', 'Foto barang'],
] as const
export type SpjPhotoGroup = {
  date?: string
  vendor?: string
  notes?: string
  store_photo?: string
  goods_photo?: string
}

const gridStyle = css({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))',
  gap: '12px',
  margin: 0,
  padding: '0',
  border: '0',
  minWidth: 0,
  '& label': { display: 'grid', gap: '5px', fontSize: '14px', minWidth: 0 },
  '& input, & select': {
    width: '100%', boxSizing: 'border-box', minWidth: 0, minHeight: '36px', padding: '6px 10px',
    border: '1px solid var(--home-border)', borderRadius: '10px',
    background: 'var(--home-bg)', color: 'var(--home-fg)', font: 'inherit',
  },
  '& :focus-visible': { outline: '2px solid var(--home-subtle)', outlineOffset: '2px' },
})

const sectionStyle = css({
  display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '12px', minWidth: 0,
  '& h2': { margin: 0, fontSize: '16px', fontWeight: 600 },
  '& p': { margin: 0, fontSize: '14px', color: 'var(--home-subtle)' },
  '& label': { display: 'grid', gap: '5px', minWidth: 0 },
  '& input[type="file"]': { width: '100%', minWidth: 0, font: 'inherit' },
  '& select': { minWidth: 0, width: '100%', padding: '6px 10px', border: '1px solid var(--home-border)',
    borderRadius: '10px', background: 'var(--home-bg)', color: 'var(--home-fg)', font: 'inherit' },
})

const evidenceRowStyle = css({
  display: 'flex', gap: '8px', alignItems: 'center',
  '& a': { flex: 1, minWidth: 0, overflowWrap: 'anywhere', color: 'inherit' },
})

export function spjDetailsFromFields(fields: Record<string, unknown>): SpjDetails {
  return Object.fromEntries(
    Object.keys(details).map((key) => [key, typeof fields[key] === 'string' ? fields[key] : '']),
  )
}

type PackageProps = {
  evidence: SpjEvidence[]
  selected: string[]
  groups: SpjPhotoGroup[]
  roles: Record<string, string>
  onRole: (id: string, role: string) => void
  disabled: boolean
  canUpload: boolean
  uploadDisabled: boolean
  uploading: boolean
  onUpload: (file: File) => void
  onSelect: (ids: string[]) => void
  onGroups: (groups: SpjPhotoGroup[]) => void
}

export function matchPhotoRoles(groups: SpjPhotoGroup[], roles: Record<string, string>) {
  return groups.map((group) => ({
    ...group,
    store_photo: roles[group.store_photo ?? ''] === 'store_photo' ? group.store_photo : '',
    goods_photo: roles[group.goods_photo ?? ''] === 'goods_photo' ? group.goods_photo : '',
  }))
}

export async function attachSpjEvidence(file: File, knowledgeId: string, conversationId: string) {
  const invalid = validateClientUpload(file)
  if (invalid) throw new Error(invalid)
  const upload = await postLibraryUpload(file).done
  if (!upload.ok) throw new Error(upload.error)
  const attachment = await postAddKnowledgeFileJson(knowledgeId, upload.file.id)
  if (!attachment.ok) throw new Error(attachment.error)
  const updated = await fetch(routes.spj.open.href({ conversationId }), { method: 'POST' })
  if (!updated.ok) throw new Error('Bukti tersimpan. Buka ulang draf untuk memuatnya.')
}

export function spjPackageFields(props: PackageProps) {
  const { evidence, selected, groups, disabled } = props
  const images = evidence.filter((file) =>
    selected.includes(file.id) && /\.(jpg|jpeg|png|webp)$/i.test(file.name),
  )
  const ordered = [...selected, ...evidence.map((row) => row.id).filter((id) => !selected.includes(id))]
  const byId = new Map(evidence.map((row) => [row.id, row]))
  function move(index: number, target: number) {
    const ids = [...selected]
    ;[ids[index], ids[target]] = [ids[target], ids[index]]
    props.onSelect(ids)
  }

  return (
    <>
      <section mix={sectionStyle}>
        <h2>Bukti paket</h2>
        <p>Pilih berkas dan atur urutan lampiran PDF.</p>
        {props.canUpload ? (
          <label>
            {props.uploading ? 'Mengunggah bukti…' : 'Unggah bukti'}
            <input type="file" accept={ACCEPTED_UPLOAD_ACCEPT} disabled={disabled || props.uploadDisabled}
              mix={on('change', (event) => {
                const file = event.currentTarget.files?.item(0)
                if (file) props.onUpload(file)
                event.currentTarget.value = ''
              })} />
          </label>
        ) : null}
        {ordered.map((id, index) => {
          const file = byId.get(id)
          if (!file) return null
          const included = selected.includes(id)
          const assigned = groups.some((group) => group.store_photo === id || group.goods_photo === id)
          return (
            <div key={id}>
              <div mix={evidenceRowStyle}>
                <input type="checkbox" checked={included} disabled={disabled || assigned}
                  aria-label={`Sertakan ${file.name}`}
                  mix={on('change', () => props.onSelect(
                    included ? selected.filter((value) => value !== id) : [...selected, id],
                  ))} />
                <a href={routes.files.content.href({ fileId: id })} target="_blank" rel="noreferrer">{file.name}</a>
                {included ? <>
                  <button type="button" aria-label={`Naikkan ${file.name}`} disabled={disabled || index === 0}
                    mix={on('click', () => move(index, index - 1))}>&uarr;</button>
                  <button type="button" aria-label={`Turunkan ${file.name}`} disabled={disabled || index === selected.length - 1}
                    mix={on('click', () => move(index, index + 1))}>&darr;</button>
                </> : null}
              </div>
              <label>
                Peran bukti
                {file.receipt_hint ? <small>Dugaan nota dari OCR. Periksa isi berkas.</small> : null}
                <select aria-label={`Peran ${file.name}`} value={props.roles[id] ?? ''} disabled={disabled}
                  mix={on('change', (event) => props.onRole(id, event.currentTarget.value))}>
                  {evidenceRoles.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            </div>
          )
        })}
      </section>
      <section mix={sectionStyle}>
        <h2>Foto toko dan barang</h2>
        {groups.map((group, index) => {
          function update(key: keyof SpjPhotoGroup, value: string) {
            props.onGroups(groups.map((item, current) => index === current ? { ...item, [key]: value } : item))
          }
          return (
            <fieldset key={index} disabled={disabled} mix={gridStyle}>
              <legend>Dokumentasi {index + 1}</legend>
              {([['date', 'Tanggal'], ['vendor', 'Nama toko'], ['notes', 'Keterangan barang']] as const)
                .map(([key, label]) => (
                  <div key={key}><strong>{label}</strong><p>{group[key] || 'Belum tersedia'}</p></div>
                ))}
              {([['store_photo', 'Foto toko'], ['goods_photo', 'Foto barang']] as const)
                .map(([key, label]) => (
                  <label key={key}>{label}
                    <select value={group[key] ?? ''} mix={on('change', (event) => update(key, event.currentTarget.value))}>
                      <option value="">Pilih foto</option>
                      {images.filter((image) => props.roles[image.id] === key || image.id === group[key])
                        .map((image) => <option key={image.id} value={image.id}>{image.name}</option>)}
                    </select>
                  </label>
                ))}
              {!disabled && groups.length > 1
                ? <button type="button" mix={on('click', () => props.onGroups(groups.filter((_, i) => i !== index)))}>
                    Hapus dokumentasi {index + 1}
                  </button>
                : null}
            </fieldset>
          )
        })}
        {!disabled ? <button type="button" disabled={groups.length >= 50}
          mix={[spjReviewDownloadStyle, on('click', () => props.onGroups([...groups, {}]))]}>
          Tambah dokumentasi
        </button> : null}
      </section>
    </>
  )
}
