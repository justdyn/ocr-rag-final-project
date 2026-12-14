/** Pure sizing math for the image reviewer — no DOM, no UI imports. */
export const IMAGE_ZOOM_STEPS = [50, 75, 100, 150, 200, 300]
export const MIN_IMAGE_ZOOM = 25
export const MAX_IMAGE_ZOOM = 400
export const IMAGE_PAD = 32

export function imageReviewerMenuLabels(candidates: readonly { kind: 'image' | 'pdf' | 'xlsx' | 'docx' }[]): string[] {
  const names = { image: 'Image', pdf: 'PDF', xlsx: 'Spreadsheet', docx: 'Document' }
  const counts = { image: 0, pdf: 0, xlsx: 0, docx: 0 }
  return candidates.map(({ kind }) => `${names[kind]} ${++counts[kind]}`)
}

export function clampImageZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 100
  return Math.min(MAX_IMAGE_ZOOM, Math.max(MIN_IMAGE_ZOOM, zoom))
}

/**
 * Displayed pixel size: "fit" (never upscaled past natural size) inside the box
 * minus padding, then multiplied by zoom/100. Returns null until sizes are known.
 */
export function fitImageSize(
  box: { width: number; height: number },
  natural: { width: number; height: number },
  zoom: number,
  pad: number = IMAGE_PAD,
): { width: number; height: number } | null {
  if (!(natural.width > 0) || !(natural.height > 0)) return null
  if (!(box.width > 0) || !(box.height > 0)) return null
  let availW = Math.max(1, box.width - pad * 2)
  let availH = Math.max(1, box.height - pad * 2)
  let fit = Math.min(availW / natural.width, availH / natural.height, 1)
  let scale = fit * (clampImageZoom(zoom) / 100)
  return { width: Math.max(1, Math.round(natural.width * scale)), height: Math.max(1, Math.round(natural.height * scale)) }
}
