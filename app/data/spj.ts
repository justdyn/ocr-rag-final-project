/**
 * SPJ draft data helpers — server fetch against FastAPI; ownership, totals and
 * the confirm gate stay upstream. Do not import this module from clientEntry.
 */
import { backendFetch } from './backend.ts'
import { throwIfNotOk } from './files.ts'

export type SpjDraftRecord = {
  id: string
  knowledge_id: string
  conversation_id?: string | null
  fields: unknown
  document_total_computed: number
  confirmed: boolean
  revision?: string
  spby_default_mak?: string
  spby_summaries?: { total: number; terbilang: string }[]
}

export async function createSpjDraft(
  accessToken: string,
  knowledgeId: string,
): Promise<SpjDraftRecord> {
  let response = await backendFetch(
    `/api/knowledge/${encodeURIComponent(knowledgeId)}/spj/draft`,
    { method: 'POST', accessToken },
  )
  await throwIfNotOk(response)
  return (await response.json()) as SpjDraftRecord
}

export async function openSpjDraft(accessToken: string, conversationId: string): Promise<SpjDraftRecord> {
  let response = await backendFetch(
    `/api/conversations/${encodeURIComponent(conversationId)}/spj/draft`,
    { method: 'POST', accessToken },
  )
  await throwIfNotOk(response)
  return (await response.json()) as SpjDraftRecord
}

export async function getSpjDraft(
  accessToken: string,
  draftId: string,
): Promise<SpjDraftRecord> {
  let response = await backendFetch(`/api/spj/drafts/${encodeURIComponent(draftId)}`, {
    method: 'GET',
    accessToken,
  })
  await throwIfNotOk(response)
  return (await response.json()) as SpjDraftRecord
}

export async function confirmSpjDraft(
  accessToken: string,
  draftId: string,
  revision: string | null = null,
): Promise<SpjDraftRecord> {
  let response = await backendFetch(
    `/api/spj/drafts/${encodeURIComponent(draftId)}/confirm`,
    { method: 'POST',
    headers: revision ? { 'X-SPJ-Revision': revision } : undefined, accessToken },
  )
  await throwIfNotOk(response)
  return (await response.json()) as SpjDraftRecord
}

/**
 * Raw export passthrough — returns the upstream Response unbuffered; the
 * controller re-streams its body. Never consume the body here.
 */
export async function exportSpjDraft(
  accessToken: string,
  draftId: string,
  query = '',
): Promise<Response> {
  return backendFetch(`/api/spj/drafts/${encodeURIComponent(draftId)}/export${query}`, {
    method: 'GET',
    accessToken,
  })
}

export async function suggestSpjRevision(accessToken: string, draftId: string, body: unknown) {
  let response = await backendFetch(`/api/spj/drafts/${encodeURIComponent(draftId)}/suggest`, {
    method: 'POST', accessToken, body,
  })
  await throwIfNotOk(response)
  return response.json()
}

export async function reextractSpjDraft(accessToken: string, draftId: string, body: unknown): Promise<SpjDraftRecord> {
  let response = await backendFetch(`/api/spj/drafts/${encodeURIComponent(draftId)}/reextract`, {
    method: 'POST', accessToken, body,
  })
  await throwIfNotOk(response)
  return (await response.json()) as SpjDraftRecord
}

export async function patchSpjDraft(
  accessToken: string,
  draftId: string,
  body: unknown,
): Promise<SpjDraftRecord> {
  let response = await backendFetch(
    `/api/spj/drafts/${encodeURIComponent(draftId)}`,
    { method: 'PATCH', accessToken, body },
  )
  await throwIfNotOk(response)
  return (await response.json()) as SpjDraftRecord
}
