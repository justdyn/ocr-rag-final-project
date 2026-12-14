/** Coalesce XHR upload ticks so progress re-renders stay off the text-input path. */
export const PROGRESS_THROTTLE_MS = 180

export function createProgressThrottle(
  emit: (fraction: number) => void,
  intervalMs: number = PROGRESS_THROTTLE_MS,
): (fraction: number) => void {
  let lastEmit = 0
  let pending: number | null = null
  let timer: ReturnType<typeof setTimeout> | null = null

  function flush(value: number) {
    lastEmit = Date.now()
    pending = null
    emit(value)
  }

  return (fraction: number) => {
    let value = Math.min(1, Math.max(0, fraction))
    if (value >= 1) {
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
      flush(1)
      return
    }
    let now = Date.now()
    let wait = intervalMs - (now - lastEmit)
    if (wait <= 0) {
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
      flush(value)
      return
    }
    pending = value
    if (timer) return
    timer = setTimeout(() => {
      timer = null
      if (pending != null) flush(pending)
    }, wait)
  }
}

/**
 * One 0..1 value across both phases so the ring never resets to 0:
 *   uploading  → 0 .. UPLOAD_WEIGHT   (real XHR bytes)
 *   pending    → UPLOAD_WEIGHT        (queued for ingestion)
 *   processing → UPLOAD_WEIGHT .. 1   (server stage: OCR → chunk → embed)
 */
export const UPLOAD_WEIGHT = 0.4

export function overallAttachmentProgress(
  status: string,
  uploadFraction: number | null,
  serverFraction: number | null,
): number {
  let clamp = (v: number) => Math.min(1, Math.max(0, v))
  if (status === 'ready') return 1
  if (status === 'uploading') return clamp(uploadFraction ?? 0) * UPLOAD_WEIGHT
  if (status === 'pending') return UPLOAD_WEIGHT
  if (status === 'processing') {
    return UPLOAD_WEIGHT + clamp(serverFraction ?? 0.05) * (1 - UPLOAD_WEIGHT)
  }
  return clamp(uploadFraction ?? 0)
}
