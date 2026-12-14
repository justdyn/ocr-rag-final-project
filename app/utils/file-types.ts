/**
 * Serializable file shapes shared by server actions and clientEntry UI.
 * Kept in utils/ (not data/) so browser modules never import the FastAPI client.
 */

export type FileStatusValue = 'pending' | 'processing' | 'ready' | 'failed' | string

/** JSON-safe meta bag for clientEntry hydration (no `unknown`). */
export type FileMeta = Record<string, string | number | boolean | null>

export type FileRecord = {
  id: string
  filename: string
  status: FileStatusValue
  extraction_method: string | null
  ocr_confidence: number | null
  hash: string | null
  meta: FileMeta | null
  created_at: number
  updated_at: number
}

/** Paginated owner file list from GET /api/files (and BFF /files/list). */
export type FileListPage = {
  items: FileRecord[]
  page: number
  limit: number
  total: number
  has_more: boolean
}

export type LibraryFileType = 'all' | 'images' | 'documents'

export type FileListParams = {
  q?: string
  type?: LibraryFileType
  page?: number
  limit?: number
}


export type FileStatusRecord = {
  id: string
  status: FileStatusValue
  extraction_method: string | null
  error: string | null
  /** 0..1 ingestion stage progress while processing; null when unknown. */
  progress?: number | null
}

export type FileFieldsRecord = {
  id: string
  status: string
  fields: Record<string, unknown> | null
  document_total_computed: number | null
}

export function isActiveStatus(status: FileStatusValue): boolean {
  return status === 'pending' || status === 'processing'
}
