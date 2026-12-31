import { on } from 'remix/component'
import { stepHeadingClass } from './spj-wizard-nav.tsx'
import { spbyFields } from '../utils/spby-fields.ts'
import type { SpjPhotoGroup } from '../utils/spj-photo-roles.ts'
import type { SpjDetails } from './spj-package-fields.tsx'
import type { SpjLineProposal } from './spj-review-panel.tsx'
import { Badge } from './primitives/badge.tsx'
import { DatePicker } from './primitives/date-picker.tsx'
import { Button } from './primitives/button.tsx'
import { TextInput } from './primitives/form-controls.tsx'
import { spjDraftFieldsStyle } from './styles/spj/spj-draft-stepper-styles.ts'
import { rulesFallbackReasons, spjInlineError, spjWizardStore } from './spj-wizard-store.tsx'
import { MAX_STORES } from './spj-wizard-stores.ts'

const activityFields = [
  { key: 'activity', label: 'Nama kegiatan' }, { key: 'program', label: 'Program studi' },
] as const

type Fields = {
  details: SpjDetails[]
  suggestedSlots: Partial<Record<'activity' | 'program' | 'purpose' | 'mak', string>>
  errors: Record<string, string>
  invalidProps: (id: string) => { 'aria-invalid'?: true; 'aria-describedby'?: string }
}

export function wizardContext({ details, suggestedSlots, errors, invalidProps, editActivity }: Fields & {
  editActivity: (key: 'activity' | 'program', value: string) => void
}) {
  return <section data-wizard-motion="" aria-labelledby="spj-stepper-activity">
              <h3 id="spj-stepper-activity" data-step-heading="" tabIndex={-1} className={stepHeadingClass}>Konteks</h3>
              <p className="mb-6 text-oai-text-secondary">Isi kegiatan yang tercantum pada dokumen SPJ.</p>
              <div mix={spjDraftFieldsStyle}>{activityFields.map(({ key, label }) => <label><span>{label}{suggestedSlots[key] === details[0]?.[key] ? <> <Badge>Disarankan otomatis</Badge></> : null}</span>
                <TextInput id={`spj-activity-${key}`} value={details[0]?.[key] ?? ''} required maxLength={1000} {...invalidProps(`spj-activity-${key}`)}
                  mix={on('input', (event) => {
                    editActivity(key, event.currentTarget.value)
                  })} />
                {spjInlineError(`spj-activity-${key}`, errors[`spj-activity-${key}`])}
              </label>)}</div>
            </section>
}

export function wizardStores({ details, groups, suggestedSlots, errors, invalidProps, editHeader,
  lines, selected, currency, busy, edit, remove, restore, add, move, removeStore, addStore, reextract, lineProposals }: Fields &
  Pick<Parameters<typeof spjWizardStore>[0], 'lines' | 'selected' | 'currency' | 'busy' | 'edit' | 'remove' | 'restore' | 'add'
    | 'move' | 'removeStore'> & {
    groups: SpjPhotoGroup[]
    lineProposals: SpjLineProposal[]
    editHeader: (index: number, key: typeof spbyFields[number][0] | 'vendor', value: string) => void
    addStore: () => void
    reextract: (trigger: HTMLElement) => void
  }) {
  const storeNames = details.map((_, index) => (groups.find((group) => group.spby_index === index) ?? groups[index])?.vendor ?? '')
  return <section data-wizard-motion="" aria-labelledby="spj-stepper-spby">
              <div className="flex flex-wrap items-start justify-between gap-oai-4">
                <h3 id="spj-stepper-spby" data-step-heading="" tabIndex={-1} className={stepHeadingClass}>SPBY per toko</h3>
                <Button variant="outline" size="lg" disabled={busy} onClick={(event) => reextract(event.currentTarget as HTMLButtonElement)}>
                  Baca ulang nota</Button>
              </div>
              <p className="mb-6 text-oai-text-secondary">Periksa rincian pembayaran dan barang di setiap toko.</p>
              <div className="grid gap-6">
                {details.map((document, index) => {
                  const store = groups.find((group) => group.spby_index === index) ?? groups[index]
                  return spjWizardStore({
                  index, vendor: store?.vendor ?? '', lines, selected, currency,
                  rulesReasons: rulesFallbackReasons(lineProposals, lines, index),
                  error: errors[`spj-store-${index}-items`], edit, remove, restore, add, busy,
                  storeNames, errors, invalidProps, move, removeStore,
                  fields: <div mix={spjDraftFieldsStyle}>
                    <label>Nama toko<TextInput id={`spj-shop-${index}-name`} value={store?.vendor ?? ''} maxLength={1000}
                      mix={on('input', (event) => editHeader(index, 'vendor', event.currentTarget.value))} /></label>
                    {spbyFields.map(([key, label]) => {
                      const id = `spj-shop-${index}-${key}`
                      if (key === 'date') return <div className="grid content-start gap-2">
                        <label for={id}>{label}</label>
                        <DatePicker id={id} value={document[key] ?? ''} {...invalidProps(id)}
                          onSelect={(value) => {
                            editHeader(index, 'date', value)
                          }} />
                        {spjInlineError(id, errors[id])}
                      </div>
                      return <label><span>{label}{document[key] && suggestedSlots[key as keyof typeof suggestedSlots] === document[key] ? <> <Badge>Disarankan otomatis</Badge></> : null}</span>
                        <TextInput id={id} value={document[key] ?? ''} required maxLength={1000} {...invalidProps(id)}
                          mix={on('input', (event) => {
                            editHeader(index, key, event.currentTarget.value)
                          })} />
                        {spjInlineError(id, errors[id])}
                      </label>
                    })}
                  </div>,
                })})}
                <div data-add-store=""><Button variant="outline" size="lg" disabled={busy || details.length >= MAX_STORES}
                  onClick={addStore}>+ Tambah toko</Button></div>
              </div>
            </section>
}
