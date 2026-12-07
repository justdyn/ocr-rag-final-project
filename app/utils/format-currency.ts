/** Whole-unit currency for display, id-ID locale; falls back to "CODE 1.234" for unknown currency codes. */
export function formatCurrency(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value)
  } catch {
    return `${currency} ${value.toLocaleString('id-ID')}`
  }
}
