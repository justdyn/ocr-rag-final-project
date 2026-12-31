import { ReviewerResize } from './resize.tsx'
import { Alert } from '../primitives/alert.tsx'
import { Button } from '../primitives/button.tsx'
import { on, type Handle } from 'remix/component'
import type { FilePreview, PreviewCandidate, PreviewCell, PreviewSheet } from '../../utils/file-preview-types.ts'
import { routes } from '../../routes.ts'
import { prefersReducedMotion } from '../../utils/motion.ts'
import { CellBar } from './cell-bar.tsx'
import { DocFrame } from './doc-frame.tsx'
import { ImageViewer } from './image-viewer.tsx'
import { SheetGrid } from './sheet-grid.tsx'
import { SheetTabs } from './sheet-tabs.tsx'
import { ReviewerToolbar } from './toolbar.tsx'
import { emptyCell, sheetOffsets } from '../../utils/sheet-window.ts'
import { motionSeconds, reviewerAnimation } from './reviewer-motion.ts'

export type ReviewerProps = { candidate?: PreviewCandidate; candidates: PreviewCandidate[]; mode: 'split'|'full'|'full-chat'|'sheet-chat'; title: string; data: FilePreview | null; error: string | null; loading: boolean; onMode:(mode:'split'|'full'|'full-chat'|'sheet-chat', animate?:boolean)=>void; onSwitch:(id:string)=>void; onClose:(animate?:boolean)=>void }
function firstVisible(sheet: PreviewSheet): PreviewCell {
  let { colOffsets, rowOffsets } = sheetOffsets(sheet)
  let col = colOffsets.findIndex((end, index) => index > 0 && end > colOffsets[index - 1]!) || 1
  let row = rowOffsets.findIndex((end, index) => index > 0 && end > rowOffsets[index - 1]!) || 1
  return emptyCell(row, col)
}
export function FileReviewer(handle: Handle<ReviewerProps>) {
  let zoom = 100, outgoingZoom = 100, shown: PreviewCandidate | undefined
  type Pane = Pick<ReviewerProps, 'data' | 'error' | 'loading'> & { candidate: PreviewCandidate }
  let current: Pane | undefined
  let outgoing: Pane | undefined
  let motion: AbortController | undefined
  handle.signal.addEventListener('abort', () => motion?.abort(), { once: true })
  const key = (pane: Pane) => pane.candidate.id + (pane.loading ? ':loading' : '')

  return () => {
    let { candidate, candidates, mode, data, error, loading, onMode, onSwitch, onClose } = handle.props
    if (candidate && candidate.id !== shown?.id) {
      outgoingZoom = zoom
      // Send gives an open draft its file id: still the same image.
      if (candidate.id !== shown?.draft?.fileId) zoom = 100
    }
    shown = candidate ?? shown
    if (candidate && (!current || !loading || current.loading)) {
      if (current && current.candidate.id !== candidate.id && !current.loading && !prefersReducedMotion()) {
        motion?.abort()
        const controller = motion = new AbortController()
        outgoing = current
        handle.queueTask(() => {
          if (controller.signal.aborted) return
          const content = document.querySelector('[data-reviewer-content]')
          const oldPane = content?.querySelector<HTMLElement>('[data-reviewer-outgoing]')
          const newPane = content?.querySelector<HTMLElement>('[data-reviewer-pane]:not([data-reviewer-outgoing])')
          if (!oldPane || !newPane) return
          newPane.style.opacity = '0'
          newPane.removeAttribute('data-reviewer-incoming')
          const duration = motionSeconds('fast')
          void Promise.all([
            reviewerAnimation(oldPane, { opacity: [1, 0] }, duration, controller.signal),
            reviewerAnimation(newPane, { opacity: [0, 1] }, duration, controller.signal),
          ]).then(() => {
            if (controller.signal.aborted) return
            outgoing = undefined
            handle.update()
          })
        })
      }
      current = { candidate, data, error, loading }
    }
    return <aside data-file-reviewer="" data-lenis-prevent="" data-preview-hidden={!candidate ? '' : undefined} aria-hidden={!candidate || mode === 'sheet-chat' || undefined} role={mode === 'sheet-chat' ? undefined : 'region'} aria-label={mode === 'sheet-chat' ? undefined : 'File preview'} inert={!candidate || mode === 'sheet-chat'} tabIndex={-1} mix={on('keydown', event => { if (event.key === 'Escape' && !event.defaultPrevented) onClose() })} className="col-start-2 flex min-h-0 min-w-0 flex-1 origin-top-left flex-col relative border-s border-oai-border bg-oai-bg-primary text-oai-body text-oai-text-primary">
      {candidate && mode === 'split' && <ReviewerResize />}
      <div data-reviewer-resize-shield="" aria-hidden="true" />
      {candidate && <ReviewerToolbar candidate={candidate} candidates={candidates} mode={mode} setMode={onMode} switchFile={onSwitch} close={onClose} zoom={zoom} setZoom={(value) => { zoom = value; handle.update() }}/>}
      <div data-reviewer-content="" aria-busy={loading} className="relative min-h-0 flex-1 overflow-clip">
        {candidate && [outgoing, current].map(pane => pane && <ReviewerPane key={key(pane)} {...pane} zoom={pane.candidate.id === candidate.id ? zoom : outgoingZoom}
          outgoing={pane === outgoing} incoming={Boolean(outgoing && pane === current)}
          switching={loading && !pane.loading} retry={() => onSwitch(pane.candidate.id)} />)}
      </div>
    </aside>
  }
}

type PaneProps = Pick<ReviewerProps, 'data' | 'error' | 'loading'> & {
  candidate: PreviewCandidate;
  zoom: number; outgoing: boolean; incoming: boolean; switching: boolean; retry: () => void
}

function ReviewerPane(handle: Handle<PaneProps>) {
  let sheetIndex = 0, selected: PreviewCell | null = null, activeSheet: PreviewSheet | undefined
  let pdfLoaded = false
  return () => {
    const { candidate, data, error, loading, zoom, outgoing, incoming, switching, retry } = handle.props
    const sheet = data?.kind === 'xlsx' ? data.sheets[sheetIndex] : undefined
    if (sheet && sheet !== activeSheet) { activeSheet = sheet; selected = firstVisible(sheet) }
    const pdf = candidate.kind === 'pdf' && !error
    const src = candidate.src ?? (candidate.outputId
      ? routes.spjOutput.file.href({ outputId: candidate.outputId, kind: 'pdf' }) + '?inline=1'
      : routes.files.content.href({ fileId: candidate.id }))
    return <div data-reviewer-pane={candidate.kind} data-reviewer-outgoing={outgoing ? '' : undefined}
      data-reviewer-incoming={incoming ? '' : undefined}
      inert={outgoing || switching} aria-hidden={outgoing || undefined}
      className="absolute inset-0 flex min-h-0 flex-col overflow-clip bg-oai-bg-primary">
      {data?.truncated ? <Alert tone="warning" title="Partial preview. Some content was not included." /> : null}
      {loading ? previewSkeleton() : null}
      {error ? <div className="m-oai-8"><Alert tone="error" title={error} action={<Button variant="outline" onClick={retry}>Retry preview</Button>} /></div> : null}
      {data?.kind === 'xlsx' && sheet && selected ? <><CellBar cell={selected}/><SheetGrid sheet={sheet} zoom={zoom} selected={selected} select={(cell) => { selected = cell; handle.update() }}/><SheetTabs sheets={data.sheets} active={sheetIndex} select={(index) => { sheetIndex = index; activeSheet = undefined; handle.update() }}/></> : null}
      {data?.kind === 'docx' ? <div className="min-h-0 flex-1 bg-oai-bg-elevated-secondary"><DocFrame html={data.html} filename={data.filename} zoom={zoom}/></div> : null}
      {candidate.kind === 'image' ? <ImageViewer src={src} filename={candidate.filename} zoom={zoom} /> : null}
      {pdf ? <>
        <iframe src={src} title={candidate.filename} className="absolute inset-0 size-full border-0"
          mix={on<HTMLIFrameElement, 'load'>('load', () => { pdfLoaded = true; handle.update() })} />
        {pdfLoaded ? null : previewSkeleton()}
      </> : null}
    </div>
  }
}

function previewSkeleton() {
  return <div role="status" className="pointer-events-none absolute inset-0 flex flex-col gap-oai-4 bg-oai-bg-primary p-oai-8">
    <span className="sr-only">Loading preview…</span>
    <div className="h-6 w-1/3 rounded-oai-md bg-oai-bg-tertiary" />
    <div className="min-h-0 flex-1 rounded-oai-md bg-oai-bg-tertiary" />
  </div>
}
