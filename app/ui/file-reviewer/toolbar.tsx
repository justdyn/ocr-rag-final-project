import type { Handle } from 'remix/component'
import { routes } from '../../routes.ts'
import type { PreviewCandidate } from '../../utils/file-preview-types.ts'
import { Icon } from '../icons.tsx'
import { Menu } from '../primitives/menu.tsx'
import { Tooltip } from '../primitives/tooltip.tsx'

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
    let download = candidate.outputId
      ? routes.spjOutput.file.href({ outputId: candidate.outputId, kind: candidate.kind })
      : routes.files.content.href({ fileId: candidate.id })
    let modeLabel = mode === 'split' ? 'Enter full view' : 'Exit full view'

    return <header className="flex h-14 shrink-0 items-center gap-oai-2 bg-oai-bg-primary px-oai-6 text-oai-text-primary sm:gap-oai-4">
      <div className="min-w-0 max-w-[16rem] flex-auto">
        <Menu id="reviewer-file" label="Choose file"
          triggerClassName="flex h-9 max-w-full items-center gap-oai-2 rounded-oai-full border border-oai-border bg-oai-bg-tertiary px-oai-4 text-oai-web-body-sm"
          triggerContent={<>
            <Icon name={candidate.kind === 'xlsx' ? 'Spreadsheet' : 'FileDocument'} size={18} />
            <span className="min-w-0 truncate" title={candidate.filename}>{candidate.filename}</span>
            <span className="shrink-0"><Icon name="ChevronDown" size={16} /></span>
          </>}
          items={candidates.map(file => ({ label: file.filename, checked: file.id === candidate.id, onSelect: () => switchFile(file.id) }))} />
      </div>
      <div className="ms-auto flex shrink-0 items-center gap-oai-2 sm:gap-oai-4">
        <div inert={candidate.kind === 'pdf'} className={candidate.kind === 'pdf' ? 'invisible' : undefined}>
          <Menu id="reviewer-zoom" label="Zoom"
            triggerClassName="inline-flex h-9 items-center gap-oai-2 rounded-oai-full border border-oai-border px-oai-4 text-oai-web-caption hover:bg-oai-bg-tertiary"
            triggerContent={<>{zoom}%<Icon name="ChevronDown" size={12} /></>}
            items={[50, 68, 75, 100, 125, 150].map(value => ({
              label: `${value}%`, checked: value === zoom, onSelect: () => setZoom(value),
            }))} />
        </div>
        <Tooltip id="reviewer-download-tip" label={`Download ${candidate.filename}`} description="Download file"
          icon={<Icon name="DownloadTray" size={18} />} variant="outline" href={download} download={candidate.filename} />
        <Tooltip id="reviewer-mode-tip" label={modeLabel} description={modeLabel} variant="outline"
          icon={<Icon name={mode === 'split' ? 'PictureInPicture' : 'ExitFullView'} size={18} />}
          onClick={event => setMode(mode === 'split' ? 'full' : 'split', event.detail > 0)} />
        <Tooltip id="reviewer-close-tip" label="Close reviewer" description="Close reviewer" variant="outline"
          icon={<Icon name="X" size={18} />} onClick={event => close(event.detail > 0)} />
      </div>
    </header>
  }
}
