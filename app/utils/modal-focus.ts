/** Shared modal focus + scroll helpers (DOM only; no ui/actions/server imports). */

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

/** Visible, enabled focusable descendants of `root`, in DOM order. */
export function focusableWithin(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) =>
      !(el as HTMLButtonElement | HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement).disabled &&
      el.offsetParent !== null,
  )
}

/** Wrap Tab / Shift+Tab at the ends of `root`. Computed per keypress so it is never stale. */
export function trapTab(event: KeyboardEvent, root: HTMLElement): void {
  if (event.key !== 'Tab') return
  let nodes = focusableWithin(root)
  if (nodes.length === 0) return
  let first = nodes[0]
  let last = nodes[nodes.length - 1]
  let current = document.activeElement as HTMLElement | null
  let outside = !current || !nodes.includes(current) // dialog root (or anything non-focusable) is "outside" the ring
  if (event.shiftKey && (outside || current === first)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (outside || current === last)) {
    event.preventDefault()
    first.focus()
  }
}

/** Hide body scroll; the returned function releases it. */
export function lockScroll(): () => void {
  document.body.style.overflow = 'hidden'
  return () => {
    document.body.style.overflow = ''
  }
}

/** Return focus to whatever opened the modal. */
export function restoreFocus(opener: HTMLElement | null): void {
  opener?.focus()
}
