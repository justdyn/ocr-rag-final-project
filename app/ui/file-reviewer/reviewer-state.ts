import type { Handle } from 'remix/component'
import { routes } from '../../routes.ts'
import type { ChatMessage } from '../../utils/chat-types.ts'
import { previewCandidates } from '../../utils/sheet-window.ts'
import type { FilePreview } from '../../utils/file-preview-types.ts'
import { SHELL_COPY } from '../../utils/chat-shell-copy.ts'
import { prefersReducedMotion } from '../../utils/motion.ts'
import { canSplitReviewer, watchReviewerLayout } from '../chat-shell/sidebar-reviewer-layout.ts'
import { motionSeconds, parseTracks, reviewerAnimation, reviewerTracksAnimation } from './reviewer-motion.ts'

export function createReviewerState(
  handle: Pick<Handle, 'signal' | 'update' | 'queueTask'>,
  getMessages: () => ChatMessage[],
  getConversationId: () => string | null,
) {
  let previewId: string | null = null
  let previewData: FilePreview | null = null
  let previewError: string | null = null
  let previewLoading = false
  let previewAbort: AbortController | null = null
  let previewTrigger: HTMLElement | null = null
  let previewMotion: AbortController | null = null
  let trackMotion: AbortController | null = null
  let reviewerMode: 'none'|'split'|'full'|'full-chat'|'sheet-chat' = 'none'
  let requestedView: 'split'|'full' = 'split'
  let reviewerMobile = typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches

  function writeReviewerUrl(push: boolean) {
    if (!getConversationId()) return
    let url = new URL(window.location.href)
    if (previewId) { url.searchParams.set('preview', previewId); url.searchParams.set('view', requestedView) }
    else { url.searchParams.delete('preview'); url.searchParams.delete('view') }
    window.history[push ? 'pushState' : 'replaceState'](null, '', `${url.pathname}${url.search}${url.hash}`)
  }

  function loadPreview(id: string | null, push = false, trigger?: HTMLElement, animateOpen = false) {
    const host = document.querySelector<HTMLElement>('[data-chat-host]')
    const panel = host?.querySelector<HTMLElement>('[data-file-reviewer]')
    const interrupted = previewMotion && panel ? readSlide(panel) : null
    previewMotion?.abort(); previewMotion = null
    previewAbort?.abort(); previewAbort = null
    const firstOpen = !previewId || Boolean(trigger)
    previewId = id; previewData = null; previewError = null; previewLoading = false
    if (trigger) {
      previewTrigger = trigger
    }
    let candidate = previewCandidates(getMessages()).find((item) => item.id === id)
    if (id && candidate && (candidate.kind === 'xlsx' || candidate.kind === 'docx')) {
      previewAbort = new AbortController(); previewLoading = true
      let controller = previewAbort
      fetch(routes.files.preview.href({ fileId: id }), { signal: controller.signal }).then(async (response) => {
        if (!response.ok) throw Object.assign(new Error(), { status: response.status })
        return await response.json() as FilePreview
      }).then((data) => { if (previewAbort === controller) previewData = data }).catch((error: unknown) => {
        if (previewAbort !== controller || (error instanceof DOMException && error.name === 'AbortError')) return
        let status = typeof error === 'object' && error && 'status' in error ? Number(error.status) : 502
        previewError = SHELL_COPY.filePreviewErrors[status as keyof typeof SHELL_COPY.filePreviewErrors] ?? SHELL_COPY.filePreviewErrors[502]
      }).finally(() => { if (previewAbort !== controller) return; previewLoading = false; handle.update() })
    }
    if (candidate) {
      reviewerMode = reviewerMode === 'full-chat' || reviewerMode === 'sheet-chat' ? reviewerMobile ? 'sheet-chat' : 'full-chat' : requestedView === 'split' && canSplitReviewer() ? 'split' : 'full'
    } else { previewId = null; reviewerMode = 'none' }
    if (push) writeReviewerUrl(true)
    trackMotion?.abort(); trackMotion = null
    const opening = Boolean(candidate && firstOpen && animateOpen && !prefersReducedMotion())
    host?.toggleAttribute('data-preview-opening', opening)
    handle.update()
    if (candidate && firstOpen) handle.queueTask(() => {
      host?.removeAttribute('data-preview-opening')
      if (!panel || previewId !== id) return
      panel.focus({ preventScroll: true })
      if (opening) slide(panel, true, interrupted)
    })
    else if (!candidate) {
      const opener = previewTrigger
      previewTrigger = null
      if (opener?.isConnected) handle.queueTask(() => opener.focus())
    }
  }

  function readSlide(panel: HTMLElement) {
    const style = getComputedStyle(panel)
    const x = style.transform === 'none' ? 0 : new DOMMatrixReadOnly(style.transform).m41
    return { transform: `translateX(${x}px)`, opacity: Number(style.opacity) }
  }

  function slide(panel: HTMLElement, open: boolean, from: ReturnType<typeof readSlide> | null) {
    const controller = previewMotion = new AbortController()
    const start = from ?? { transform: 'translateX(100%)', opacity: 0.6 }
    panel.style.transform = start.transform
    panel.style.opacity = String(start.opacity)
    void reviewerAnimation(panel, {
      transform: [start.transform, open ? 'translateX(0px)' : 'translateX(100%)'],
      opacity: [start.opacity, open ? 1 : 0.6],
    }, motionSeconds(open ? 'slow' : 'base'), controller.signal).then(() => {
      if (controller.signal.aborted) return
      previewMotion = null
      if (!open) loadPreview(null, true)
    })
  }

  function closeReviewer(shouldAnimate = true) {
    const panel = document.querySelector<HTMLElement>('[data-file-reviewer]')
    if (!previewId || !panel) return
    if (!shouldAnimate || prefersReducedMotion()) {
      loadPreview(null, true)
      return
    }
    const from = readSlide(panel)
    previewMotion?.abort()
    slide(panel, false, from)
  }

  function setReviewerMode(next: 'none'|'split'|'full'|'full-chat'|'sheet-chat', animateTrack = false) {
    if (next === 'full-chat' || next === 'sheet-chat') { reviewerMode = reviewerMobile ? 'sheet-chat' : 'full-chat'; handle.update(); return }
    if (next === 'none') { loadPreview(null, true); return }
    if (next === 'full' && (reviewerMode === 'full-chat' || reviewerMode === 'sheet-chat')) { reviewerMode = 'full'; handle.update(); return }
    requestedView = next
    const host = document.querySelector<HTMLElement>('[data-chat-host]')
    const nextMode = next === 'split' && !canSplitReviewer() ? 'full' : next
    // Read the live column widths first (mid-animation too) so a rapid second click retargets smoothly.
    const from = animateTrack && nextMode !== reviewerMode && !prefersReducedMotion() && host
      ? parseTracks(getComputedStyle(host).gridTemplateColumns) : null
    trackMotion?.abort(); trackMotion = null
    reviewerMode = nextMode
    writeReviewerUrl(true); handle.update()
    if (from && host) handle.queueTask(() => {
      const to = parseTracks(getComputedStyle(host).gridTemplateColumns)
      if (!to) return
      const controller = trackMotion = new AbortController()
      void reviewerTracksAnimation(host, from, to, motionSeconds('slow'), controller.signal).then(() => { if (trackMotion === controller) trackMotion = null })
    })
  }

  if (typeof window !== 'undefined') {
    let initialId = new URL(window.location.href).searchParams.get('preview')
    requestedView = new URL(window.location.href).searchParams.get('view') === 'full' ? 'full' : 'split'
    // SSR renders no reviewer; open it after hydration so the first client render matches.
    if (previewCandidates(getMessages()).some((item) => item.id === initialId)) handle.queueTask(() => loadPreview(initialId))
    let onOpenPreview = (event: Event) => {
      let detail = (event as CustomEvent<{ id?: string; trigger?: HTMLElement; pointer?: boolean }>).detail
      if (!detail?.id || !previewCandidates(getMessages()).some((item) => item.id === detail.id)) return
      requestedView = canSplitReviewer() ? 'split' : 'full'
      reviewerMode = requestedView
      loadPreview(detail.id, true, detail.trigger, true)
    }
    let onPopState = () => { requestedView = new URL(window.location.href).searchParams.get('view') === 'full' ? 'full' : 'split'; loadPreview(new URL(window.location.href).searchParams.get('preview')) }
    let onResize = () => {
      reviewerMobile = window.matchMedia('(max-width: 767px)').matches
      if (reviewerMode === 'none') return
      if (reviewerMode === 'full-chat' || reviewerMode === 'sheet-chat') { reviewerMode = reviewerMobile ? 'sheet-chat' : 'full-chat'; handle.update(); return }
      reviewerMode = requestedView === 'split' && canSplitReviewer() ? 'split' : 'full'; handle.update()
    }
    window.addEventListener('file-reviewer:open', onOpenPreview)
    window.addEventListener('popstate', onPopState)
    watchReviewerLayout(onResize, handle.signal)
    handle.signal.addEventListener('abort', () => { previewMotion?.abort(); trackMotion?.abort(); previewAbort?.abort(); window.removeEventListener('file-reviewer:open', onOpenPreview); window.removeEventListener('popstate', onPopState) })
  }

  return {
    reset() {
      previewMotion?.abort(); previewMotion = null
      trackMotion?.abort(); trackMotion = null
      previewAbort?.abort(); previewAbort = null
      previewTrigger = null
      previewId = null; previewData = null; previewError = null; previewLoading = false
      reviewerMode = 'none'
    },
    get props() {
      const reviewerCandidates = previewCandidates(getMessages())
      return {
        reviewerMode, reviewerMobile, reviewerCandidates,
        reviewerCandidate: reviewerCandidates.find(item => item.id === previewId),
        reviewerData: previewData, reviewerError: previewError, reviewerLoading: previewLoading,
        onReviewerMode: setReviewerMode,
        onReviewerSwitch: (id: string) => loadPreview(id, true),
        onReviewerClose: closeReviewer,
      }
    },
  }
}
