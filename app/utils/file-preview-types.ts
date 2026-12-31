export type CellValueType = 's' | 'n' | 'd' | 'b' | 'e'
export type PreviewCell = { r: number; c: number; v: string | null; f: string | null; bold: boolean; italic: boolean; align: string | null; wrap: boolean; font_size: number | null; border: Record<string, string | null>; fill: string | null; t?: CellValueType; color?: string }
export type PreviewSheet = { name: string; max_row: number; max_col: number; col_widths: Record<string, number>; row_heights: Record<string, number>; merges: string[]; cells: PreviewCell[]; default_col_width?: number; default_row_height?: number; hidden_cols?: string[]; hidden_rows?: number[] }
export type XlsxPreview = { file_id: string; kind: 'xlsx'; filename: string; sheets: PreviewSheet[]; images: { sheet: string; anchor: string; w: number; h: number }[]; truncated: boolean }
export type DocxPreview = { file_id: string; kind: 'docx'; filename: string; html: string; truncated: boolean }
export type FilePreview = XlsxPreview | DocxPreview
export type PreviewCandidate = { id: string; filename: string; kind: 'xlsx' | 'docx' | 'pdf' | 'image'; outputId?: string; src?: string; draft?: { fileId: string | null } }
