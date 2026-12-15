import assert from 'node:assert/strict'
import { test } from 'node:test'

import { backendFetch } from './backend.ts'

test('backendFetch applies an opt-in timeout and preserves caller cancellation', async (t) => {
  let fetchMock = t.mock.method(globalThis, 'fetch', async (_url: RequestInfo | URL, init?: RequestInit) => {
    let signal = init?.signal
    if (!signal) return new Response(null, { status: 204 })
    signal.throwIfAborted()
    return new Promise<Response>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
  })

  assert.equal((await backendFetch('/test', { quiet: true })).status, 204)
  assert.equal(fetchMock.mock.calls[0].arguments[1]?.signal, undefined)

  let keepAlive = setTimeout(() => {}, 1000)
  try {
    await assert.rejects(backendFetch('/test', { quiet: true, timeoutMs: 1 }), {
      name: 'TimeoutError',
    })
  } finally {
    clearTimeout(keepAlive)
  }

  let controller = new AbortController()
  let pending = backendFetch('/test', {
    quiet: true,
    timeoutMs: 1000,
    signal: controller.signal,
  })
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
})
