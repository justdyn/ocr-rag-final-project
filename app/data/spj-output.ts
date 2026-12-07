/** Phase 2a output endpoints. Keep auth and upstream fetch on the server. */
import { backendFetch } from './backend.ts'

export type SpjOutputKind = 'xlsx' | 'docx' | 'pdf'

export function generateSpjOutput(accessToken: string, draftId: string, body: unknown): Promise<Response> {
  return backendFetch(`/api/spj/drafts/${encodeURIComponent(draftId)}/generate`, {
    method: 'POST', accessToken, body,
  })
}

export function getSpjOutputFile(
  accessToken: string,
  outputId: string,
  kind: SpjOutputKind,
): Promise<Response> {
  return backendFetch(`/api/spj/outputs/${encodeURIComponent(outputId)}/files/${kind}`, {
    method: 'GET', accessToken,
  })
}
