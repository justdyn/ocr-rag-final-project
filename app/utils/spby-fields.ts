/** Required SPBY header fields and the date helper the SPBY form uses. Pure; no UI. */
export const spbyFields = [
  ['date', 'Tanggal SPBY'], ['payee', 'Kepada'],
  ['purpose', 'Untuk pembayaran'], ['recipient_nip', 'NIP penerima'],
] as const

const indonesianMonths = 'januari februari maret april mei juni juli agustus september oktober november desember'.split(' ')

/** Accepts "27 September 2026" or ISO "2026-09-27"; returns a valid ISO date, else "". */
export function calendarDate(value: string): string {
  const words = /^(\d{1,2})\s+([a-z]+)\s+(\d{4})$/i.exec(value.trim())
  const month = words ? indonesianMonths.indexOf(words[2].toLowerCase()) + 1 : 0
  const iso = words && month
    ? `${words[3]}-${String(month).padStart(2, '0')}-${words[1].padStart(2, '0')}`
    : value.trim()
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(iso)) return ''
  const date = new Date(iso)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : ''
}
