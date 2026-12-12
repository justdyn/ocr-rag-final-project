import { Button } from './primitives/button.tsx'
import { TextInput, Textarea } from './primitives/form-controls.tsx'
import { css, on, ref, type Handle } from 'remix/component'

import { calendarDate, spbyFields } from '../utils/spby-fields.ts'
import type { SpjDetails } from './spj-package-fields.tsx'

const spbyEditFields = [...spbyFields, ['mak', 'Kegiatan / Output / MAK']] as const

type Props = {
  index: number
  document: SpjDetails
  disabled: boolean
  save: (document: SpjDetails) => Promise<boolean>
  cancel: () => void
}

const formStyle = css({
  display: 'grid', gap: '16px',
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))',
  '& label': { display: 'grid', gap: '6px', fontSize: '14px', alignContent: 'start' },
  '& label[data-wide]': { gridColumn: '1 / -1' },
})
const actionsStyle = css({ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px 12px' })

export function SpbyForm(handle: Handle<Props>) {
  const values = handle.props.document
  const initialDate = calendarDate(values.date ?? '')
  let focused = false
  const firstMissing = spbyFields.find(([field]) => !values[field]?.trim())?.[0] ?? 'date'
  function focusField(node: Element | null, key: string) {
    if (!focused && node instanceof HTMLElement && key === firstMissing && !handle.props.disabled) {
      focused = true
      node.focus()
    }
  }
  return () => (
    <form aria-label={`Data SPBY ${handle.props.index + 1}`} mix={[
      formStyle,
      on('submit', async (event) => {
        event.preventDefault()
        if (handle.props.disabled) return
        const edited = { ...values }
        for (const [key] of spbyEditFields) {
          const field = event.currentTarget.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${key}"]`)
          if (field && (key !== 'date' || field.value !== initialDate)) edited[key] = field.value
        }
        if (await handle.props.save(edited) && !handle.signal.aborted) {
          handle.props.cancel()
        }
      }),
    ]}>
      {spbyEditFields.map(([key, label]) => {
        return (
          <label key={key} data-wide={key === 'purpose' ? '' : undefined}>
            {label}
            {key === 'purpose' ? (
              <Textarea id={`spby-${handle.props.index}-${key}`} name={key} rows={2} maxLength={1000} disabled={handle.props.disabled}
                defaultValue={values[key] ?? ''} mix={ref((node) => focusField(node, key))} />
            ) : key === 'date' ? (
              <TextInput id={`spby-${handle.props.index}-${key}`} name={key} type="date" defaultValue={initialDate} disabled={handle.props.disabled}
                mix={ref((node) => focusField(node, key))} />
            ) : (
              <TextInput id={`spby-${handle.props.index}-${key}`} name={key} maxLength={key === 'recipient_nip' ? 32 : 1000}
                defaultValue={values[key] ?? ''} disabled={handle.props.disabled}
                inputMode={key === 'recipient_nip' ? 'numeric' : undefined}
                mix={ref((node) => focusField(node, key))} />
            )}
            {key === 'date' && !initialDate && values.date ? <small>Tanggal tersimpan: {values.date}</small> : null}
          </label>
        )
      })}
      <div mix={actionsStyle}>
        <Button type="submit" variant="primary" disabled={handle.props.disabled}>
          {handle.props.disabled ? 'Menyimpan…' : 'Simpan SPBY'}
        </Button>
        <Button variant="outline" disabled={handle.props.disabled} onClick={handle.props.cancel}>Batal</Button>
      </div>
    </form>
  )
}

const documentsStyle = css({
  display: 'grid', gap: '12px',
  '& h2, & h3, & p, & dl, & dd': { margin: 0 },
  '& h2': { fontSize: '18px', fontWeight: 650 },
  '& h3': { fontSize: '15px' },
  '& article': {
    display: 'grid', gap: '16px', padding: '16px',
    border: '1px solid var(--color-oai-border-light)', borderRadius: '16px', minWidth: 0,
  },
  '& dl': {
    display: 'grid', gap: '12px 20px',
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))',
  },
  '& dt': { color: 'var(--color-oai-text-tertiary)', fontSize: '13px' },
  '& dd': { fontSize: '14px', overflowWrap: 'anywhere' },
  '& > button': { justifySelf: 'start' },
})

type DocumentsProps = {
  documents: SpjDetails[]
  editing: number | null
  locked: boolean
  busy: boolean
  summaries?: { total: number; terbilang: string }[]
  format: (total: number) => string
  edit: (index: number | null) => void
  restoreFocus: (index: number, element: HTMLElement | null) => void
  save: (index: number, values: SpjDetails) => Promise<boolean>
  add: () => void
  remove: () => void
}

export function renderSpbyDocuments(props: DocumentsProps) {
  return (
    <section mix={documentsStyle} aria-labelledby="spby-heading">
      <h2 id="spby-heading">Data SPBY</h2>
      <p>{props.locked ? 'SPJ sudah dikonfirmasi.' : 'Simpan data yang tersedia, lalu lengkapi sebelum membuka preview.'}</p>
      {props.documents.map((document, index) => {
        const missing = spbyFields.filter(([key]) => !document[key]?.trim())
        const summary = props.summaries?.[index]
        const values = [
          ...spbyEditFields.map(([key, label]) => [label, document[key]]),
          ['Penerima uang/Uang Muka Kerja', document.payee],
          ['Lunas dibayar tanggal', document.date],
          ['Diterima tanggal', document.date],
          ['Total nominal', summary ? props.format(summary.total) : undefined],
          ['Terbilang', summary?.terbilang],
        ]
        return (
          <article key={index} id={`spby-document-${index}`} tabIndex={-1}>
            <div mix={actionsStyle}>
              <h3>SPBY {index + 1}</h3>
              {!props.locked && props.editing === null ? (
                <Button variant="outline" disabled={props.busy}
                  mix={ref((node) => props.restoreFocus(index, node))} onClick={() => props.edit(index)}>
                  {missing.length ? 'Lengkapi SPBY' : 'Edit SPBY'}
                </Button>
              ) : null}
              {!props.locked && props.editing === null && index > 0 && index === props.documents.length - 1 ? (
                <Button variant="outline" disabled={props.busy} onClick={() => props.remove()}>Hapus SPBY {index + 1}</Button>
              ) : null}
            </div>
            {missing.length && !props.locked ? (
              <p>Belum lengkap: {missing.map(([, label]) => label).join(', ')}.</p>
            ) : null}
            {props.editing === index ? (
              <SpbyForm index={index} document={document} disabled={props.busy}
                save={(values) => props.save(index, values)} cancel={() => props.edit(null)} />
            ) : (
              <dl>{values.map(([label, value]) => (
                <div key={label}><dt>{label}</dt><dd>{value || 'Belum tersedia'}</dd></div>
              ))}</dl>
            )}
          </article>
        )
      })}
      {!props.locked && props.editing === null && props.documents.length < 50 ? (
        <Button variant="outline" disabled={props.busy}
          mix={ref((node) => props.restoreFocus(props.documents.length, node))} onClick={() => props.add()}>Tambah SPBY</Button>
      ) : null}
    </section>
  )
}
