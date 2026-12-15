/**
 * Server-only FastAPI base URL + fetch helper.
 * Lives in data/ as the persistence/API boundary (styleguide §2.1) — never import from clientEntry modules.
 */

import { AsyncLocalStorage } from 'node:async_hooks'

export const pageLoadSignal = new AsyncLocalStorage<AbortSignal>()

const DEFAULT_BACKEND_API_URL = 'http://127.0.0.1:8000'

export function getBackendApiUrl(): string {
  let raw = process.env.BACKEND_API_URL?.trim()
  if (!raw) return DEFAULT_BACKEND_API_URL
  return raw.replace(/\/$/, '')
}

export type BackendFetchOptions = {
  method?: string
  /** JSON-serializable object, or FormData for multipart uploads (no Content-Type set). */
  body?: unknown
  /** When set, sent as `Authorization: Bearer <token>`. Never log or echo this. */
  accessToken?: string
  /** Override Accept (default application/json). Use text/event-stream for SSE proxies. */
  accept?: string
  signal?: AbortSignal
  /** Optional deadline in milliseconds, including response body reads. */
  timeoutMs?: number
  headers?: HeadersInit
  /** Suppress URL diagnostics for requests whose query can contain personal data. */
  quiet?: boolean
}

export async function backendFetch(
  path: string,
  options: BackendFetchOptions = {},
): Promise<Response> {
  let url = `${getBackendApiUrl()}${path.startsWith('/') ? path : `/${path}`}`
  let headers = new Headers(options.headers)
  headers.set('Accept', options.accept ?? 'application/json')
  let body: BodyInit | undefined

  if (options.body instanceof FormData) {
    // Let fetch set multipart boundary — do not set Content-Type manually.
    body = options.body
  } else if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json')
    body = JSON.stringify(options.body)
  }

  if (options.accessToken) {
    headers.set('Authorization', `Bearer ${options.accessToken}`)
  }

  if (!options.quiet) console.log('[backendFetch] url:', url, 'method:', options.method ?? (options.body !== undefined ? 'POST' : 'GET'))
  const pageSignal = pageLoadSignal.getStore()
  let signal = options.signal && pageSignal ? AbortSignal.any([options.signal, pageSignal]) : options.signal ?? pageSignal
  const timeoutMs = options.timeoutMs ?? (pageSignal ? 8000 : undefined)
  if (timeoutMs !== undefined) {
    let timeout = AbortSignal.timeout(timeoutMs)
    signal = signal ? AbortSignal.any([signal, timeout]) : timeout
  }
  let response = await fetch(url, {
    method: options.method ?? (options.body !== undefined ? 'POST' : 'GET'),
    headers,
    body,
    signal,
  })
  if (!options.quiet) console.log('[backendFetch] response.status:', response.status, 'response.ok:', response.ok)
  return response
}
