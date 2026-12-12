import assert from 'node:assert/strict'
import { test } from 'node:test'

import { router } from '../../router.ts'
import { routes } from '../../routes.ts'

const origin = 'http://localhost'
const previewPath = routes.files.preview.href({ fileId: 'file-1' })
const preview = {
  file_id: 'file-1', filename: 'Report.docx', kind: 'docx',
  html: '<div><p>Report</p></div>', truncated: false,
}

test('Office preview requires a session and passes private JSON and upstream errors through', async (t) => {
  let status = 200
  let fetchMock = t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    let { pathname } = new URL(String(input))
    if (pathname === '/api/auth/login') {
      return Response.json({
        access_token: 'preview-test-token', token_type: 'bearer',
        user: { id: 'u1', email: 'test@example.com', name: 'Test', role: 'user' },
      })
    }
    assert.equal(pathname, '/api/files/file-1/preview')
    assert.equal(init?.method, 'GET')
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer preview-test-token')
    return Response.json(status === 200 ? preview : { detail: 'Preview unavailable' }, { status })
  })

  let anonymous = await router.fetch(new Request(origin + previewPath))
  assert.equal(anonymous.status, 303)
  assert.equal(fetchMock.mock.callCount(), 0)

  let login = await router.fetch(new Request(origin + routes.login.action.href(), {
    method: 'POST',
    body: new URLSearchParams({ email: 'test@example.com', password: 'password' }),
  }))
  assert.equal(login.status, 303)
  let cookie = login.headers.get('Set-Cookie')
  assert.ok(cookie)
  assert.match(cookie, /HttpOnly/i)

  for (status of [200, 404, 413, 415, 422]) {
    let response = await router.fetch(new Request(origin + previewPath, {
      headers: { Cookie: cookie.split(';')[0]! },
    }))
    assert.equal(response.status, status)
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
    assert.match(response.headers.get('Content-Type') ?? '', /^application\/json/)
    assert.deepEqual(await response.json(), status === 200 ? preview : { detail: 'Preview unavailable' })
  }

  status = 500
  let unavailable = await router.fetch(new Request(origin + previewPath, {
    headers: { Cookie: cookie.split(';')[0]! },
  }))
  assert.equal(unavailable.status, 502)
  assert.deepEqual(await unavailable.json(), { error: 'File preview is unavailable.' })
})
