import { formatCurrency } from '../utils/format-currency.ts'
import { computeLocalTotal } from '../utils/spj-form-state.ts'
import type { SpjEvidence, SpjPhotoGroup } from '../utils/spj-photo-roles.ts'
import type { SpjDetails } from './spj-package-fields.tsx'
import type { SpjLineItem } from './spj-review-panel.tsx'
import { spbyFields, calendarDate } from '../utils/spby-fields.ts'
import { Button } from './primitives/button.tsx'
import { Icon } from './icons.tsx'
import { Alert } from './primitives/alert.tsx'
import { stepHeadingClass, wizardSteps } from './spj-wizard-nav.tsx'
import type { WizardMissing } from './spj-wizard-errors.ts'

type Review = {
  details: SpjDetails[]
  groups: SpjPhotoGroup[]
  lines: SpjLineItem[]
  evidence: SpjEvidence[]
  selected: string[]
  notes: Record<string, string>
  currency: string
  missing: WizardMissing[]
  edit: (step: number, field: string) => void
}

const dateFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'UTC' })

export function spjWizardReview({ details, groups, lines, evidence, selected, notes, currency, missing, edit }: Review) {
  const editButton = (step: number, field: string) => <Button size="lg" variant="ghost"
    iconLeft={<Icon name="Pencil" size={16} />} onClick={() => edit(step, field)}>Ubah</Button>
  return <section data-wizard-motion="" aria-labelledby="spj-stepper-review">
              <h3 id="spj-stepper-review" data-step-heading="" tabIndex={-1} className={stepHeadingClass}>Tinjau</h3>
              <p className="mb-6 text-oai-text-secondary">Periksa data dan lampiran sebelum membuat dokumen SPJ.</p>
              {missing.length ? <div id="spj-missing" tabIndex={-1} className="mb-6 rounded-oai-xl outline-none">
                <Alert tone="warning" title={`Lengkapi ${missing.length} isian sebelum membuat draft`}>
                  <ul className="divide-y divide-oai-border-light">{missing.map(({ id, message, step }) =>
                    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-1">
                      <span><span className="text-oai-text-secondary">{wizardSteps[step - 1]}: </span>{message}</span>
                      {editButton(step, id)}
                    </li>)}</ul>
                </Alert>
              </div> : null}
              <p className="mb-oai-4">Total draft: <strong>{formatCurrency(computeLocalTotal(lines, true, selected), currency)}</strong></p>
              <dl className="mb-6 divide-y divide-oai-border-light">
                {([['activity', 'Nama kegiatan'], ['program', 'Program studi']] as const).map(([key, label]) =>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2">
                    <div><dt className="text-sm text-oai-text-secondary">{label}</dt><dd>{details[0]?.[key]}</dd></div>
                    {editButton(1, `spj-activity-${key}`)}
                  </div>)}
              </dl>
              {details.map((document, index) => {
                const store = groups.find((group) => group.spby_index === index) ?? groups[index]
                let shopLines = lines.filter((line) => (line.spby_index ?? 0) === index && line.included !== false)
                return <section key={index} className="mb-6 break-words rounded-oai-lg border border-oai-border-light p-oai-6">
                  <h4>{store?.vendor || `Toko ${index + 1}`}</h4>
                  <dl className="my-4 divide-y divide-oai-border-light">
                    {spbyFields.map(([key, label]) => {
                      const value = document[key] ?? ''
                      const iso = key === 'date' && calendarDate(value)
                      return <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2">
                        <div><dt className="text-sm text-oai-text-secondary">{label}</dt><dd>{iso ? dateFormat.format(new Date(iso)) : value}</dd></div>
                        {editButton(2, `spj-shop-${index}-${key}`)}
                      </div>
                    })}
                  </dl>
                  <ul>{shopLines.map((line) => <li>{line.desc}: {line.qty ?? ''} × {line.unit_price === null ? '' : formatCurrency(line.unit_price, currency)}
                    {line.source === 'manual' ? <small> (Manual)</small> : line.ocr_desc && line.ocr_desc !== line.desc
                      ? <small> (OCR: {line.ocr_desc})</small> : null}
                  </li>)}</ul>
                  <p>Estimasi total: {formatCurrency(computeLocalTotal(shopLines, true, selected), currency)}</p>
                  {groups.map((group, position) => {
                    if (group.spby_index !== index) return null
                    const noteId = group.store_photo || group.goods_photo
                    return <div className="mt-4 border-t border-oai-border-light pt-4">
                      <p>Foto toko: {evidence.find((file) => file.id === group.store_photo)?.name || 'Belum diunggah'}</p>
                      <p>Foto barang: {evidence.find((file) => file.id === group.goods_photo)?.name || 'Belum diunggah'}</p>
                      {noteId && notes[noteId] ? <p>Keterangan: {notes[noteId]}</p> : null}
                      {editButton(3, `spj-note-${position}`)}
                    </div>
                  })}
                </section>
              })}
            </section>
}
