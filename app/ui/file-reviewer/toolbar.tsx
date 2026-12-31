import type { Handle } from 'remix/component'
import { routes } from '../../routes.ts'
import type { PreviewCandidate } from '../../utils/file-preview-types.ts'
import { Icon } from '../icons.tsx'
import { Button, IconButton, focusRing } from '../primitives/button.tsx'
import { Menu } from '../primitives/menu.tsx'
import { Tooltip } from '../primitives/tooltip.tsx'
import { IMAGE_ZOOM_STEPS, imageReviewerMenuLabels } from '../../utils/image-view.ts'

type Mode = 'split' | 'full' | 'full-chat' | 'sheet-chat'
type ToolbarProps = {
  candidate: PreviewCandidate
  candidates: PreviewCandidate[]
  mode: Mode
  setMode: (mode: Mode, animate?: boolean) => void
  switchFile: (id: string) => void
  close: (animate?: boolean) => void
  zoom: number
  setZoom: (zoom: number) => void
}

export function ReviewerToolbar(handle: Handle<ToolbarProps>) {
  return () => {
    let { candidate, candidates, mode, setMode, switchFile, close, zoom, setZoom } = handle.props
    let download = candidate.src ?? (candidate.outputId
      ? routes.spjOutput.file.href({ outputId: candidate.outputId, kind: candidate.kind })
      : routes.files.content.href({ fileId: candidate.id }))
    let modeLabel = mode === 'split' ? 'Enter full view' : 'Exit full view'
    let image = candidate.kind === 'image'
    let labels = image ? imageReviewerMenuLabels(candidates) : candidates.map(file => file.filename)
    let pill = 'bg-oai-bg-primary shadow-oai-200'
    let modeIcon = <Icon name={mode === 'split' ? 'PictureInPicture' : 'ExitFullView'} size={18} />
    let closeIcon = <Icon name="X" size={18} />
    let toggleMode = (event: MouseEvent) => setMode(mode === 'split' ? 'full' : 'split', event.detail > 0)
    let closePreview = (event: MouseEvent) => close(event.detail > 0)

    return <header className={`flex h-14 shrink-0 items-center gap-oai-2 text-oai-text-primary ${image ? 'bg-oai-bg-elevated-secondary px-oai-4' : 'bg-oai-bg-primary px-oai-6 sm:gap-oai-4'}`}>
      <div className="min-w-0 max-w-[16rem] flex-auto">
        <Menu id="reviewer-file" label="Choose file"
          triggerClassName={`flex h-9 max-w-full items-center gap-oai-2 rounded-oai-full border border-oai-border px-oai-4 text-oai-web-body-sm ${image ? pill : 'bg-oai-bg-tertiary'}`}
          triggerContent={<>
            <Icon name={candidate.kind === 'xlsx' ? 'Spreadsheet' : candidate.kind === 'image' ? 'ImageFile' : 'FileDocument'} size={18} />
            <span className="min-w-0 truncate" title={image ? undefined : candidate.filename}>{image ? 'Image' : candidate.filename}</span>
            <span className="shrink-0"><Icon name="ChevronDown" size={16} /></span>
          </>}
          items={candidates.map((file, index) => ({ label: labels[index]!, checked: file.id === candidate.id, onSelect: () => switchFile(file.id) }))} />
      </div>
      <div className="ms-auto flex shrink-0 items-center gap-oai-2 sm:gap-oai-4">
        <div inert={candidate.kind === 'pdf'} className={candidate.kind === 'pdf' ? 'invisible' : undefined}>
          <Menu id="reviewer-zoom" label="Zoom"
            triggerClassName={`inline-flex h-9 items-center gap-oai-2 rounded-oai-full border border-oai-border px-oai-4 hover:bg-oai-bg-tertiary ${image ? `text-oai-web-body-sm tabular-nums ${pill}` : 'text-oai-web-caption'}`}
            triggerContent={<>{zoom}%<Icon name="ChevronDown" size={12} /></>}
            items={(candidate.kind === 'image' ? IMAGE_ZOOM_STEPS : [50, 68, 75, 100, 125, 150]).map(value => ({
              label: `${value}%`, checked: value === zoom, onSelect: () => setZoom(value),
            }))} />
        </div>
        {image ? <>
          <a href={download} download={candidate.filename} aria-label={`Download ${candidate.filename}`}
            className={`grid size-9 place-items-center rounded-oai-full border border-oai-border hover:bg-oai-bg-tertiary ${pill} ${focusRing}`}>
            <Icon name="DownloadTray" size={18} />
          </a>
          <div className={`flex items-center rounded-oai-full border border-oai-border p-oai-1 ${pill}`}>
            <Button variant="secondary" size="sm" iconLeft={modeIcon} onClick={toggleMode}><span>{modeLabel}</span></Button>
            <IconButton variant="ghost" size="sm" icon={closeIcon} aria-label="Close reviewer" onClick={closePreview} />
          </div>
        </> : <>
        <Tooltip id="reviewer-download-tip" label={`Download ${candidate.filename}`} description="Download file"
          icon={<Icon name="DownloadTray" size={18} />} variant="outline" href={download} download={candidate.filename} />
        <Tooltip id="reviewer-mode-tip" label={modeLabel} description={modeLabel} variant="outline"
          icon={modeIcon} onClick={toggleMode} />
        <Tooltip id="reviewer-close-tip" label="Close reviewer" description="Close reviewer" variant="outline"
          icon={closeIcon} onClick={closePreview} />
        </>}
      </div>
    </header>
  }
}
