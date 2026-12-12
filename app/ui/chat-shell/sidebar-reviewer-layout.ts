import { SIDEBAR, SPLIT_CONTENT_MIN } from '../../utils/sidebar-pref.ts'

export function canSplitReviewer() {
  const collapsed = document.querySelector<HTMLElement>('[data-shell]')?.dataset.sidebarCollapsed === 'true'
  return window.innerWidth >= Math.max(1024, SPLIT_CONTENT_MIN + (collapsed ? SIDEBAR.rail : SIDEBAR.min))
}

export function watchReviewerLayout(onResize: () => void, signal: AbortSignal) {
  window.addEventListener('resize', onResize, { signal })
  window.addEventListener('tensho:sidebar-resize', onResize, { signal })
}
