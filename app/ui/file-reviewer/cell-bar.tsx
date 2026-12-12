import type { Handle } from 'remix/component'
import type { PreviewCell } from '../../utils/file-preview-types.ts'

function colName(value: number) { let name = ''; while (value) { value--; name = String.fromCharCode(value % 26 + 65) + name; value = Math.floor(value / 26) } return name }
export function CellBar(handle: Handle<{ cell: PreviewCell | null }>) {
  return () => <div className="grid min-h-10 grid-cols-[72px_36px_minmax(0,1fr)] items-center border-b border-oai-border px-3 text-oai-caption text-oai-text-primary">
    <span aria-label="Cell address">{handle.props.cell ? `${colName(handle.props.cell.c)}${handle.props.cell.r}` : 'A1'}</span><span className="text-center italic text-oai-text-secondary">fx</span><output className="grid min-w-0 truncate" aria-label="Cell value"><span className="truncate">{handle.props.cell?.f ?? ''}</span><span className="truncate">{handle.props.cell?.v ?? ''}</span></output>
  </div>
}
