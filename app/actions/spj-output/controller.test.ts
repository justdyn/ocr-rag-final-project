import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { router } from '../../router.ts'
import { routes } from '../../routes.ts'
import { ACCESS_TOKEN_KEY, sessionCookie, sessionStorage } from '../../middleware/session.ts'

const token = 'spj-output-test.jwt'

async function cookieHeader(): Promise<string> {
  let session = await sessionStorage.read(null)
  session.set(ACCESS_TOKEN_KEY, token)
  let raw = await sessionStorage.save(session)
  assert.ok(raw)
  let value = await sessionCookie.serialize(JSON.stringify({ value: raw, expires: Date.now() + 60_000 }))
  return value.split(';')[0]!
}

describe('SPJ output BFF', () => {
  it('requires a session before downloading output files', async () => {
    let response = await router.fetch(new Request(
      `http://localhost${routes.spjOutput.file.href({ outputId: 'output-3', kind: 'pdf' })}`,
    ))
    assert.equal(response.status, 303)
    assert.match(response.headers.get('Location') ?? '', /login/)
  })

  it('streams download body and forwards backend headers with session authorization', async () => {
    let originalFetch = globalThis.fetch
    let observedUrl = ''
    let observedAuthorization = ''
    globalThis.fetch = async (input, init) => {
      observedUrl = String(input)
      observedAuthorization = new Headers(init?.headers).get('Authorization') ?? ''
      return new Response('pdf-bytes', { headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="Draft-SPJ-v3.pdf"',
        'Content-Length': '9',
        'Cache-Control': 'private, no-store',
      } })
    }
    try {
      let response = await router.fetch(new Request(
        `http://localhost${routes.spjOutput.file.href({ outputId: 'output-3', kind: 'pdf' })}`,
        { headers: { Cookie: await cookieHeader() } },
      ))
      assert.equal(response.status, 200)
      assert.equal(await response.text(), 'pdf-bytes')
      assert.equal(observedAuthorization, `Bearer ${token}`)
      assert.match(observedUrl, /\/api\/spj\/outputs\/output-3\/files\/pdf$/)
      assert.equal(response.headers.get('Content-Type'), 'application/pdf')
      assert.equal(response.headers.get('Content-Disposition'), 'attachment; filename="Draft-SPJ-v3.pdf"')
      assert.equal(response.headers.get('Content-Length'), '9')
      assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
      let preview = await router.fetch(new Request(
        `http://localhost${routes.spjOutput.file.href({ outputId: 'output-3', kind: 'pdf' })}?inline=1`,
        { headers: { Cookie: await cookieHeader() } },
      ))
      assert.equal(preview.headers.get('Content-Disposition'), 'inline; filename="Draft-SPJ-v3.pdf"')
      assert.equal(await preview.text(), 'pdf-bytes')
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('proxies JSON generation body and backend response', async () => {
    let originalFetch = globalThis.fetch
    let received: unknown
    globalThis.fetch = async (_input, init) => {
      received = JSON.parse(String(init?.body))
      return Response.json({ message: { id: 'm1' }, spj_output: { id: 'o1', version: 1, files: [] } })
    }
    try {
      let response = await router.fetch(new Request(
        `http://localhost${routes.spjOutput.generate.href({ draftId: 'draft-1' })}`,
        { method: 'POST', headers: { Cookie: await cookieHeader(), 'Content-Type': 'application/json' }, body: JSON.stringify({ lines: [{ qty: 2 }] }) },
      ))
      assert.equal(response.status, 200)
      assert.deepEqual(received, { lines: [{ qty: 2 }] })
      assert.equal((await response.json() as { spj_output: { id: string } }).spj_output.id, 'o1')
    } finally {
      globalThis.fetch = originalFetch
    }
  })
})
