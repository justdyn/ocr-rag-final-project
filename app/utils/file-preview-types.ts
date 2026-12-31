export type CellValueType = 's' | 'n' | 'd' | 'b' | 'e'
export type BorderSide = { s: string; c: string } | null
export type CellBorder = { t?: BorderSide; r?: BorderSide; b?: BorderSide; l?: BorderSide }
export type PreviewCell = {
  r: number; c: number; v: string | null; f: string | null; t?: CellValueType
  bold: boolean; italic: boolean; underline?: boolean; strike?: boolean; font_name?: string | null; font_size: number | null; color?: string
  align: string | null; valign?: string | null; indent?: number; wrap: boolean; shrink?: boolean
  border: CellBorder; fill: string | null
}
export type PreviewSheet = {
  name: string; max_row: number; max_col: number; sheet_dimension?: string | null; show_grid_lines?: boolean
  col_widths: Record<string, number>; row_heights: Record<string, number>; default_col_width?: number; default_row_height?: number
  hidden_cols?: string[]; hidden_rows?: number[]; merges: string[]; cells: PreviewCell[]
}
export type XlsxPreview = { file_id: string; kind: 'xlsx'; filename: string; sheets: PreviewSheet[]; images: { sheet: string; anchor: string; w: number; h: number }[]; truncated: boolean }
export type PreviewPage = { width_px: number; height_px: number; margin_px: { t: number; r: number; b: number; l: number } }
export type DocxPreview = { file_id: string; kind: 'docx'; filename: string; html: string; pages: PreviewPage[]; truncated: boolean }
export type FilePreview = XlsxPreview | DocxPreview
export type PreviewCandidate = { id: string; filename: string; kind: 'xlsx' | 'docx' | 'pdf' | 'image'; outputId?: string; src?: string; draft?: { fileId: string | null } }
