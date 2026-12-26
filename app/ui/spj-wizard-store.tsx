import { on, type RemixNode } from 'remix/component'
import { Button, IconButton } from './primitives/button.tsx'
import { Icon, PrimitiveIcon } from './icons.tsx'
import { Badge } from './primitives/badge.tsx'
import { TextInput } from './primitives/form-controls.tsx'
import { computeLocalTotal } from '../utils/spj-form-state.ts'
import { formatCurrency } from '../utils/format-currency.ts'
import type { SpjLineItem } from './spj-review-panel.tsx'

const danger = 'text-oai-danger hover:bg-oai-danger/10 hover:text-oai-danger'

type Store = {
  index: number
  vendor: string
  fields: RemixNode
  lines: SpjLineItem[]
  selected: string[]
  currency: string
  error: string | undefined
  edit: (index: number, patch: Partial<SpjLineItem>) => void
  remove: (index: number, element: HTMLElement, trigger: HTMLElement) => void
  restore: (index: number) => void
  add: (store: number) => void
  busy: boolean
}

export function spjWizardStore({ index, vendor, fields, lines, selected, currency, error, edit, remove, restore, add, busy }: Store) {
  const shopLines = lines.map((line, position) => ({ line, position }))
    .filter(({ line }) => (line.spby_index ?? 0) === index)
  const visible = shopLines.filter(({ line }) => line.included !== false)
  const excluded = shopLines.filter(({ line }) => line.included === false)
  const money = (value: number) => formatCurrency(value, currency)
  return <section key={index} aria-labelledby={`spj-store-${index}`}
    className="min-w-0 rounded-oai-lg border border-oai-border-light p-oai-8 sm:p-oai-12">
    <header className="mb-oai-6 flex flex-wrap items-baseline justify-between gap-oai-2">
      <h4 id={`spj-store-${index}`} className="min-w-0 break-words font-semibold">{vendor || `Toko ${index + 1}`}</h4>
      <p className="text-oai-web-body-sm">Subtotal <strong className="tabular-nums">
        {money(computeLocalTotal(shopLines.map(({ line }) => line), true, selected))}
      </strong></p>
    </header>
    {fields}
    <h5 className="mb-oai-6 mt-6 font-semibold">Barang</h5>
    <div className="grid gap-oai-6">
      {visible.length === 0 ? <p className="text-oai-text-secondary">Belum ada barang untuk toko ini.</p> : null}
      {visible.map(({ line, position }) => {
        const id = `spj-line-${position}`
        return <div key={position} id={id} data-wizard-motion="" data-spj-item=""
          className="grid min-w-0 gap-oai-8 overflow-hidden rounded-oai-md bg-oai-bg-secondary p-oai-8 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] sm:p-oai-12">
          <div className="flex min-w-0 items-end justify-between gap-oai-2">
            <label className="grid min-w-0 w-full gap-oai-1 text-oai-web-caption">
              <span>Deskripsi {line.source === 'manual' ? <Badge>Manual</Badge> : line.edited ? <Badge>Diedit</Badge> : null}</span>
              <TextInput id={`${id}-description`} value={line.desc} maxLength={1000} required disabled={busy}
                mix={on('input', (event) => edit(position, { desc: event.currentTarget.value }))} />
            </label>
            <IconButton variant="ghost" size="lg" disabled={busy} className={line.source === 'manual' ? danger
              : 'text-oai-text-secondary hover:bg-oai-bg-secondary hover:text-oai-text-primary'}
              aria-label={line.source === 'manual' ? 'Hapus barang' : 'Kecualikan barang'}
              icon={<Icon name={line.source === 'manual' ? 'Trash' : 'Minus'} size={20} />}
              onClick={(event) => {
                const trigger = event.currentTarget as HTMLButtonElement
                const row = trigger.closest<HTMLElement>('[data-spj-item]')
                if (row) remove(position, row, trigger)
              }} />
          </div>
          <div data-spj-item-values="" className="grid min-w-0 grid-cols-3 items-start gap-oai-2">
            {(['qty', 'unit_price'] as const).map((key) => {
              const inputId = `${id}-${key === 'qty' ? 'qty' : 'price'}`
              return <label className="grid min-w-0 gap-oai-1 text-oai-web-caption">
                {key === 'qty' ? 'Qty' : 'Harga satuan'}
                <TextInput id={inputId} type="number" min="0" step="1" inputMode="numeric" value={line[key] ?? ''} disabled={busy}
                  aria-describedby={line[key] == null ? `${inputId}-blank` : undefined}
                  className="min-h-11 min-w-0 text-right text-base tabular-nums"
                  mix={on('input', (event) => {
                    const value = event.currentTarget.value
                    edit(position, { [key]: value === '' ? null : Number(value) })
                  })} />
                {line[key] == null ? <small id={`${inputId}-blank`} className="flex items-center gap-1 text-oai-warning">
                  <PrimitiveIcon name="Warning" size={16} />Belum diisi</small> : null}
              </label>
            })}
            <div className="min-w-0 text-oai-web-caption">
              Jumlah
              <output className="block break-words pt-oai-6 text-right font-semibold tabular-nums">
                {money(computeLocalTotal([line], true, selected))}
              </output>
            </div>
          </div>
        </div>
      })}
      <div id={`spj-store-${index}-items`} tabIndex={-1} aria-describedby={error ? `spj-store-${index}-items-error` : undefined}>
        {excluded.map(({ line, position }) =>
          <div key={position} data-restore-line={position} className="flex flex-wrap items-center gap-2 text-oai-text-secondary"><span>Dikecualikan ·</span><Button variant="outline" size="lg" disabled={busy}
            onClick={() => restore(position)}>Pulihkan {line.desc}</Button></div>)}
        {spjInlineError(`spj-store-${index}-items`, error)}
      </div>
      <div data-add-line={index}><Button variant="outline" size="lg" disabled={busy}
        onClick={() => add(index)}>+ Tambah barang</Button></div>
    </div>
  </section>
}

export function spjInlineError(id: string, message: string | undefined) {
  return <span id={`${id}-error`} aria-live="polite" data-wizard-motion=""
    className="block text-oai-web-caption text-oai-warning">
    {message ? <span>{message}</span> : null}
  </span>
}
