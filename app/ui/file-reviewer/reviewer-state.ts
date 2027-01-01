import type { Handle } from 'remix/component'
import { routes } from '../../routes.ts'
import type { ChatMessage } from '../../utils/chat-types.ts'
import { previewCandidates } from '../../utils/sheet-window.ts'
import { isDraftPreviewId, mergePreviewCandidates, resolveVanishedDraft, sameDraftCandidates } from '../../utils/draft-preview.ts'
import type { FilePreview, PreviewCandidate } from '../../utils/file-preview-types.ts'
import { SHELL_COPY } from '../../utils/chat-shell-copy.ts'
import { prefersReducedMotion } from '../../utils/motion.ts'
import { resolveReviewerView, reviewerViewPref, type ReviewerView } from '../../utils/reviewer-view-pref.ts'
import { canSplitReviewer, watchReviewerLayout } from '../chat-shell/sidebar-reviewer-layout.ts'
import { firstVisibleFocusable, isInsideVisible } from '../chat-shell/chat-scroll-surfaces.ts'
import { motionSeconds, parseTracks, reviewerAnimation, reviewerTracksAnimation } from './reviewer-motion.ts'

export function createReviewerState(
  handle: Pick<Handle, 'signal' | 'update' | 'queueTask'>,
  getMessages: () => ChatMessage[],
  getConversationId: () => string | null,
) {
  let draftCandidates: PreviewCandidate[] = []
  // A removed draft, still shown while the reviewer slides shut.
  let closingDraft: PreviewCandidate | undefined
  let previewId: string | null = null
  let previewData: FilePreview | null = null
  let previewError: string | null = null
  let previewLoading = false
  let previewAbort: AbortController | null = null
  let previewTrigger: HTMLElement | null = null
  let previewMotion: AbortController | null = null
  let trackMotion: AbortController | null = null
  let reviewerMode: 'none'|'split'|'full'|'full-chat'|'sheet-chat' = 'none'
  let requestedView: ReviewerView = 'split'
  let reviewerMobile = typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches

  function allCandidates() {
    return mergePreviewCandidates(previewCandidates(getMessages()), draftCandidates)
  }

  function writeReviewerUrl(push: boolean) {
    if (!getConversationId()) return
    let url = new URL(window.location.href)
    // Blob URLs do not survive a reload, so a draft never gets a URL or a history entry.
    const draft = isDraftPreviewId(previewId)
    if (previewId && !draft) { url.searchParams.set('preview', previewId); url.searchParams.set('view', requestedView) }
    else { url.searchParams.delete('preview'); url.searchParams.delete('view') }
    if (url.href === window.location.href) return
    window.history[push && !draft ? 'pushState' : 'replaceState'](null, '', `${url.pathname}${url.search}${url.hash}`)
  }

  function loadPreview(id: string | null, push = false, trigger?: HTMLElement, animateOpen = false) {
    const host = document.querySelector<HTMLElement>('[data-chat-host]')
    const panel = host?.querySelector<HTMLElement>('[data-file-reviewer]')
    const interrupted = previewMotion && panel ? readSlide(panel) : null
    previewMotion?.abort(); previewMotion = null
    previewAbort?.abort(); previewAbort = null
    const firstOpen = !previewId || Boolean(trigger)
    closingDraft = undefined
    previewId = id; previewData = null; previewError = null; previewLoading = false
    if (trigger) {
      previewTrigger = trigger
    }
    let candidate = allCandidates().find((item) => item.id === id)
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
      // Checked after the render: removing or sending a draft unmounts the thumb that opened it.
      // The frame lets the page position, restored by a later task of that render, settle first.
      if (opener) handle.queueTask(() => requestAnimationFrame(() => {
        const composer = '[data-chat-host] section[aria-label="Message composer"]'
        const textarea = document.querySelector<HTMLTextAreaElement>(`${composer} textarea`)
        // The textarea is disabled while a reply streams, and focusing it would leave focus on <body>.
        const fallback = textarea?.disabled ? document.querySelector<HTMLElement>(`${composer} button:not([disabled])`) : textarea
        const region = document.querySelector<HTMLElement>('[data-chat-scroll]')
        const target = !opener.isConnected ? fallback
          : !region || isInsideVisible(region, opener) ? opener : firstVisibleFocusable(region) ?? region
        target?.focus({ preventScroll: true })
      }))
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

  function openReviewer(id: string, trigger?: HTMLElement) {
    if (!allCandidates().some((item) => item.id === id)) return
    // A narrow window still shows full view; the saved split choice returns once there is room.
    requestedView = reviewerViewPref.read() ?? 'split'
    reviewerMode = requestedView
    loadPreview(id, true, trigger, true)
  }

  function setDraftCandidates(next: PreviewCandidate[]) {
    if (sameDraftCandidates(draftCandidates, next)) return
    const open = draftCandidates.find((item) => item.id === previewId)
    draftCandidates = next
    if (!open || next.some((item) => item.id === open.id)) { handle.update(); return }
    closingDraft = open
    // Send clears the strip just before it appends the message, so look for the sent copy after both.
    queueMicrotask(() => {
      const target = resolveVanishedDraft(previewId, open.draft?.fileId ?? null, previewCandidates(getMessages()))
      if (target.action === 'switch') loadPreview(target.id)
      else closeReviewer()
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
    reviewerViewPref.write(next)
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
    // SSR renders no reviewer and has no localStorage: read the saved view and open the reviewer after
    // hydration, so the first client render matches the server markup.
    handle.queueTask(() => {
      let url = new URL(window.location.href)
      let initialId = url.searchParams.get('preview')
      requestedView = resolveReviewerView(url.searchParams.get('view'), reviewerViewPref.read())
      if (allCandidates().some((item) => item.id === initialId)) loadPreview(initialId)
    })
    let onOpenPreview = (event: Event) => {
      let detail = (event as CustomEvent<{ id?: string; trigger?: HTMLElement; pointer?: boolean }>).detail
      if (detail?.id) openReviewer(detail.id, detail.trigger)
    }
    let onPopState = () => {
      let url = new URL(window.location.href)
      requestedView = resolveReviewerView(url.searchParams.get('view'), reviewerViewPref.read())
      loadPreview(url.searchParams.get('preview'))
    }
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
      draftCandidates = []
      closingDraft = undefined
      previewId = null; previewData = null; previewError = null; previewLoading = false
      reviewerMode = 'none'
    },
    get props() {
      const reviewerCandidates = allCandidates()
      return {
        reviewerMode, reviewerMobile, reviewerCandidates,
        reviewerCandidate: reviewerCandidates.find(item => item.id === previewId) ?? closingDraft,
        reviewerData: previewData, reviewerError: previewError, reviewerLoading: previewLoading,
        onReviewerMode: setReviewerMode,
        onReviewerSwitch: (id: string) => loadPreview(id, true),
        onReviewerClose: closeReviewer,
        onDraftPreviews: setDraftCandidates, onDraftPreviewOpen: openReviewer,
      }
    },
  }
}
