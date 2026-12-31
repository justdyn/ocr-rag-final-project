import { localPreference } from './local-preference.ts'

export type ReviewerView = 'split' | 'full'

export const REVIEWER_VIEW_KEY = 'tensho:reviewer-view'

export function parseReviewerView(raw: string | null | undefined): ReviewerView | null {
  return raw === 'split' || raw === 'full' ? raw : null
}

/** The last split/full choice made with the reviewer toolbar. */
export const reviewerViewPref = localPreference<ReviewerView>(REVIEWER_VIEW_KEY, parseReviewerView)

/** An explicit `?view=` (shared link, back/forward) wins over the saved choice, which wins over split. */
export function resolveReviewerView(urlView: string | null, saved: ReviewerView | null): ReviewerView {
  return parseReviewerView(urlView) ?? saved ?? 'split'
}
