import { on, ref, type Handle } from 'remix/component'
import { trapTab } from '../../utils/modal-focus.ts'
import { calendarDate } from '../../utils/spby-fields.ts'
import { Icon, PrimitiveIcon } from '../icons.tsx'
import { Button, IconButton, focusOutline } from './button.tsx'
import { fieldStyle } from './form-controls.tsx'

const fullDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'UTC' })
const monthLabel = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const weekdays = new Intl.DateTimeFormat('id-ID', { weekday: 'short', timeZone: 'UTC' })
const iso = (date: Date) => date.toISOString().slice(0, 10)
const weekIndex = (date: Date) => (date.getUTCDay() + 6) % 7
const dayOffset = (date: Date, count: number) => {
  const result = new Date(date)
  result.setUTCDate(result.getUTCDate() + count)
  return result
}
const monthStart = (date: Date) => dayOffset(date, 1 - date.getUTCDate())

export function calendarMove(date: Date, key: string) {
  const offsets: Record<string, number> = {
    ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7,
    Home: -weekIndex(date), End: 6 - weekIndex(date),
  }
  if (Object.hasOwn(offsets, key)) return dayOffset(date, offsets[key])
  if (key !== 'PageUp' && key !== 'PageDown') return null
  const month = monthStart(date)
  month.setUTCMonth(month.getUTCMonth() + (key === 'PageUp' ? -1 : 1))
  const nextMonth = new Date(month)
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1)
  return dayOffset(month, Math.min(date.getUTCDate(), dayOffset(nextMonth, -1).getUTCDate()) - 1)
}

export function DatePicker(handle: Handle<{
  id: string
  value: string
  onSelect: (value: string) => void
  'aria-invalid'?: true
  'aria-describedby'?: string
}>) {
  let active: Date
  let dialog: HTMLDialogElement
  let trigger: HTMLButtonElement
  let open = false
  const today = () => {
    const now = new Date()
    return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))
  }
  function focusDay() {
    dialog.querySelector<HTMLButtonElement>('button[data-active]')?.focus()
  }
  function close() {
    dialog.close()
    open = false
    handle.update()
    trigger.focus()
  }
  function select(date: Date) {
    handle.props.onSelect(iso(date))
    close()
  }
  return () => {
    const { id, value, onSelect, ...aria } = handle.props
    const selected = calendarDate(value)
    const first = active ? monthStart(active) : monthStart(today())
    const start = dayOffset(first, -weekIndex(first))
    return <div className="min-w-0">
      <button type="button" id={id} {...aria} aria-haspopup="dialog" aria-expanded={open}
        className={fieldStyle + ' flex min-h-11 w-full items-center gap-2 text-left text-base'}
        mix={on('click', (event) => {
          trigger = event.currentTarget
          active = selected ? new Date(selected) : today()
          open = true
          handle.update()
          handle.queueTask(() => {
            dialog.showModal()
            if (window.innerWidth >= 640) {
              const anchor = trigger.getBoundingClientRect()
              const { width, height } = dialog.getBoundingClientRect()
              dialog.style.margin = '0'
              dialog.style.left = `${Math.max(8, Math.min(anchor.left, innerWidth - width - 8))}px`
              const after = anchor.bottom + 8
              dialog.style.top = `${after + height <= innerHeight - 8 ? after : Math.max(8, anchor.top - height - 8)}px`
            } else {
              dialog.removeAttribute('style')
            }
            focusDay()
          })
        })}>
        <Icon name="Calendar" size={16} />{selected ? fullDate.format(new Date(selected)) : 'Pilih tanggal'}
      </button>
      <dialog aria-label="Pilih tanggal SPBY"
        className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[calc(100dvh-1rem)] box-border w-auto max-w-none overscroll-contain rounded-t-oai-lg bg-oai-bg-primary p-4 text-oai-text-primary backdrop:bg-black/35 sm:inset-auto sm:shadow-oai-01 sm:w-[23rem] sm:rounded-oai-lg sm:backdrop:bg-transparent"
        mix={[ref((node) => { dialog = node as HTMLDialogElement }),
          on('cancel', (event) => { event.preventDefault(); close() }),
          on('keydown', (event) => {
            event.stopPropagation()
            trapTab(event, dialog)
            if (!(event.target as HTMLElement).hasAttribute('data-day')) return
            const next = calendarMove(active, event.key)
            if (!next) return
            event.preventDefault()
            active = next
            handle.update()
            handle.queueTask(focusDay)
          })]}>
        {open ? <>
          <div className="mb-2 flex items-center justify-between gap-2">
            <IconButton size="lg" variant="ghost" aria-label="Bulan sebelumnya" icon={<Icon name="ChevronLeft" size={20} />}
              onClick={() => { active = calendarMove(active, 'PageUp')!; handle.update() }} />
            <strong aria-live="polite">{monthLabel.format(active)}</strong>
            <IconButton size="lg" variant="ghost" aria-label="Bulan berikutnya" icon={<Icon name="ChevronRight" size={20} />}
              onClick={() => { active = calendarMove(active, 'PageDown')!; handle.update() }} />
          </div>
          <div role="grid" aria-label={monthLabel.format(active)}>
            <div role="row" className="grid grid-cols-[repeat(7,minmax(0,1fr))] text-center text-sm text-oai-text-secondary">
              {Array.from({ length: 7 }, (_, index) => <span role="columnheader">{weekdays.format(dayOffset(start, index))}</span>)}
            </div>
            {Array.from({ length: 6 }, (_, week) => <div role="row" className="grid grid-cols-[repeat(7,minmax(0,1fr))]">
              {Array.from({ length: 7 }, (_, day) => {
                const date = dayOffset(start, week * 7 + day)
                const value = iso(date)
                const current = value === iso(today())
                const focused = value === iso(active)
                return <div role="gridcell" aria-selected={value === selected}>
                  <button type="button" data-day="" data-active={focused ? '' : undefined} tabIndex={focused ? 0 : -1}
                    aria-current={current ? 'date' : undefined} aria-label={fullDate.format(date)}
                    className={`min-h-11 w-full rounded-oai-md tabular-nums ${focusOutline} ${value === selected ? 'bg-oai-interactive text-oai-text-inverse' : 'hover:bg-oai-bg-tertiary'} ${current ? 'font-bold underline' : ''}`}
                    mix={on('click', () => select(date))}>{date.getUTCDate()}</button>
                </div>
              })}
            </div>)}
          </div>
          <div className="mt-3 flex justify-between gap-2">
            <Button size="lg" variant="ghost" iconLeft={<PrimitiveIcon name="Check" size={16} />} onClick={() => select(today())}>Hari ini</Button>
            <Button size="lg" variant="outline" onClick={close}>Batal</Button>
          </div>
        </> : null}
      </dialog>
    </div>
  }
}
