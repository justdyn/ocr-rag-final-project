export const reviewerCookie = 'tensho_reviewer'
export const reviewerMin = 420
export const reviewerChatMin = 456

export function reviewerMax(available: number) {
  return Math.max(reviewerMin, Math.floor(available - reviewerChatMin))
}

export function clampReviewerWidth(width: number, available: number) {
  return Math.round(Math.min(reviewerMax(available), Math.max(reviewerMin, width)))
}

export function readReviewerWidth(header: string | null) {
  const entry = header?.split(';').map(value => value.trim()).find(value => value.startsWith(reviewerCookie + '='))
  const raw = entry?.slice(reviewerCookie.length + 1)
  if (!raw || !/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) return undefined
  return Math.max(reviewerMin, Number(raw))
}
