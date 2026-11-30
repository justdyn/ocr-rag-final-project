import { css, on, type Handle } from 'remix/component'

import { routes } from '../routes.ts'
import { spjReviewConfirmStyle, spjReviewDownloadStyle } from './styles/spj/spj-review-styles.ts'

type Value = string | number | boolean
type Proposal = {
  message: string
  revision: string
  patch: Record<string, unknown>
  changes: {
    section: 'spby' | 'line' | 'photo'
    index: number
    field: string
    before: Value
    after: Value
    source: { file_id: string; name: string; excerpt: string } | null
  }[]
}

type Props = {
  draftId: string
  blocked: boolean
  apply: (patch: Record<string, unknown>) => Promise<boolean>
}

const sectionStyle = css({
  display: 'grid', gap: '12px',
  '& h2, & p, & blockquote': { margin: 0 },
  '& h2': { fontSize: '16px', fontWeight: 600 },
  '& textarea': {
    display: 'block', width: '100%', boxSizing: 'border-box', padding: '10px 12px',
    marginTop: '6px', resize: 'vertical', font: 'inherit', color: 'inherit',
    background: 'var(--home-bg)', border: '1px solid var(--home-border)', borderRadius: '10px',
  },
  '& textarea:focus-visible': { outline: '2px solid var(--home-subtle)', outlineOffset: '2px' },
  '& ol': { display: 'grid', gap: '10px', margin: 0, paddingLeft: '24px' },
  '& blockquote': { color: 'var(--home-subtle)', fontSize: '13px', overflowWrap: 'anywhere' },
})

const actionsStyle = css({ display: 'flex', flexWrap: 'wrap', gap: '8px' })

const sectionNames = { spby: 'SPBY', line: 'Baris nominal', photo: 'Dokumentasi' }
const fieldNames: Record<string, string> = {
  payee: 'Penerima', purpose: 'Uraian pembayaran', qty: 'Jumlah barang', unit_price: 'Harga satuan',
  included: 'Masuk perhitungan', date: 'Tanggal', vendor: 'Nama toko', notes: 'Keterangan barang',
  number: 'Nomor SPBY', receipt_reference: 'Rujukan kuitansi', invoice_reference: 'Rujukan nota',
  mak: 'Kegiatan / Output / MAK', code: 'Kode', tkdn: 'TKDN', program: 'Program studi',
  activity: 'Nama kegiatan', bpp_name: 'Nama BPP', bpp_nip: 'NIP BPP', ppk_name: 'Nama PPK',
  ppk_nip: 'NIP PPK', recipient_nip: 'NIP penerima',
}
function show(value: Value) {
  return typeof value === 'boolean' ? (value ? 'Ya' : 'Tidak') : String(value) || 'Kosong'
}

export function SpjRevisionPanel(handle: Handle<Props>) {
  let instruction = ''
  let proposal: Proposal | null = null
  let pending = false
  let message = ''

  async function suggest() {
    if (pending || handle.props.blocked || !instruction.trim()) return
    pending = true
    proposal = null
    message = ''
    handle.update()
    try {
      const response = await fetch(routes.spj.suggest.href({ draftId: handle.props.draftId }), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instruction }),
        signal: handle.signal,
      })
      if (!response.ok) {
        const error = await response.json().catch(() => ({}))
        throw new Error(error.error ?? 'Usulan revisi gagal dimuat.')
      }
      proposal = await response.json() as Proposal
    } catch (error) {
      message = error instanceof Error ? error.message : 'Usulan revisi gagal dimuat.'
    } finally {
      pending = false
      if (!handle.signal.aborted) handle.update()
    }
  }

  async function apply() {
    if (!proposal?.changes.length || pending || handle.props.blocked) return
    pending = true
    handle.update()
    try {
      if (await handle.props.apply({ ...proposal.patch, revision: proposal.revision })) {
        proposal = null
        instruction = ''
        message = 'Revisi diterapkan. Periksa kembali draf sebelum konfirmasi.'
      }
    } finally {
      pending = false
      if (!handle.signal.aborted) handle.update()
    }
  }

  return () => (
    <section mix={sectionStyle} aria-label="Revisi draf SPJ">
      <h2>Minta revisi</h2>
      <form mix={on('submit', (event) => { event.preventDefault(); void suggest() })}>
        <label>
          Instruksi revisi
          <textarea rows={3} maxLength={2000} required value={instruction}
            placeholder="Contoh: keluarkan nominal baris 3 karena notanya duplikat."
            disabled={pending || handle.props.blocked}
            mix={on('input', (event) => { instruction = event.currentTarget.value })} />
        </label>
        <button type="submit" disabled={pending || handle.props.blocked} mix={spjReviewConfirmStyle}>
          {pending ? 'Memproses…' : 'Minta usulan'}
        </button>
      </form>
      {message ? <p role="status">{message}</p> : null}
      {proposal ? <>
        <p role="status">{proposal.message}</p>
        {proposal.changes.length ? <>
          <ol>
            {proposal.changes.map((change) => (
              <li key={`${change.section}:${change.index}:${change.field}`}>
                <p><strong>{sectionNames[change.section]} {change.index} · {fieldNames[change.field] ?? change.field}</strong></p>
                <p>{show(change.before)} → {show(change.after)}</p>
                {change.source ? (
                  <blockquote>
                    <a href={routes.files.content.href({ fileId: change.source.file_id })} target="_blank" rel="noreferrer">
                      {change.source.name}
                    </a>
                    <p>{change.source.excerpt}</p>
                  </blockquote>
                ) : <p>Rujukan: instruksi petugas</p>}
              </li>
            ))}
          </ol>
          <div mix={actionsStyle}>
            <button type="button" disabled={pending || handle.props.blocked}
              mix={[spjReviewConfirmStyle, on('click', () => { void apply() })]}>Terapkan revisi</button>
            <button type="button" disabled={pending}
              mix={[spjReviewDownloadStyle, on('click', () => { proposal = null; handle.update() })]}>Tolak usulan</button>
          </div>
        </> : null}
      </> : null}
    </section>
  )
}
