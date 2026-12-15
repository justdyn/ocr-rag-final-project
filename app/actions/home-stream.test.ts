import assert from 'node:assert/strict'
import { test } from 'node:test'

import { streamHome } from './home-stream.ts'

const request = () => new Request('http://localhost/chat/example')

test('a fast not-found preserves the original response', async () => {
  const original = new Response('Not Found', { status: 404 })
  assert.equal(await streamHome(request(), async () => original), original)
})

test('HTML headers alone do not dismiss the prelude', async () => {
  let page!: ReadableStreamDefaultController<Uint8Array>
  const response = await streamHome(request(), async () => new Response(new ReadableStream({
    start(controller) { page = controller },
  }), { headers: { 'Content-Type': 'text/html' } }), { delayMs: 0 })
  const body = response.body!.getReader()
  assert.match(new TextDecoder().decode((await body.read()).value), /id="tensho-boot"/)
  page.enqueue(new TextEncoder().encode('<main>Page content</main>'))
  page.close()
  assert.match(new TextDecoder().decode((await body.read()).value), /Page content/)
  assert.match(new TextDecoder().decode((await body.read()).value), /data-app-ready/)
  assert.equal((await body.read()).done, true)
})

for (const status of [200, 303, 404]) {
  test(`a late ${status} follows the splash`, async () => {
    const page = Promise.withResolvers<Response>()
    const response = await streamHome(request(), () => page.promise, { delayMs: 0 })
    const body = response.body!.getReader()
    assert.match(new TextDecoder().decode((await body.read()).value), /id="tensho-boot"/)
    page.resolve(new Response(status === 200 ? 'Page content' : null, {
      status, headers: status === 303 ? { Location: '/login' } : {},
    }))
    const chunk = new TextDecoder().decode((await body.read()).value)
    assert.match(chunk, status === 200 ? /Page content/ :
      status === 303 ? /location.replace\("http:\/\/localhost\/login"\).*<noscript>/ : /Page not found/)
    await body.cancel()
  })
}

test('the total budget aborts pending work and offers a same-URL retry', async () => {
  let signal: AbortSignal | undefined
  const response = await streamHome(request(), received => {
    signal = received
    return new Promise(() => {})
  }, { delayMs: 0, totalMs: 30 })
  const html = await response.text()
  assert.equal(signal?.reason.name, 'TimeoutError')
  assert.match(html, /The page took too long to load/)
  assert.match(html, /href="http:\/\/localhost\/chat\/example"/)
})

test('disconnect closes the splash response and aborts the work', async () => {
  const client = new AbortController()
  let signal: AbortSignal | undefined
  const response = await streamHome(new Request(request(), { signal: client.signal }), received => {
    signal = received
    return new Promise(() => {})
  }, { delayMs: 0 })
  client.abort()
  assert.doesNotMatch(await response.text(), /role="alert"/)
  assert.equal(signal?.aborted, true)
})
