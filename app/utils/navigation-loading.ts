export function showWhileNavigating(finished: Promise<unknown>, signal: AbortSignal, show: (visible: boolean) => void) {
  if (signal.aborted) return
  const timer = setTimeout(() => show(true), 300)
  let active = true
  function clear() {
    if (!active) return
    active = false
    clearTimeout(timer)
    signal.removeEventListener('abort', clear)
    show(false)
  }
  signal.addEventListener('abort', clear, { once: true })
  void finished.then(clear, clear)
}
