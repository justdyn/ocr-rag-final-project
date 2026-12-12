import assert from 'node:assert/strict'
import { test } from 'node:test'
import { router } from '../router.ts'
import { routes } from '../routes.ts'

test('UI gallery returns 404 to guests and production users, and admits both roles in development', async t => {
  let role = 'user'
  let lookupCount = 0
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    let url = new URL(String(input))
    if (url.pathname === '/api/auth/login') {
      return Response.json({ access_token: 'test-token', token_type: 'bearer', user: { role } })
    }
    if (url.pathname === '/api/auth/me') {
      lookupCount++
      return Response.json({ role })
    }
    throw new Error(`Unexpected test request: ${url.pathname}`)
  })
  let origin = 'http://localhost'
  let path = routes.uiGallery.href()
  let requestGallery = (cookie?: string) => router.fetch(new Request(origin + path, {
    headers: cookie ? { Cookie: cookie } : undefined,
  }))
  assert.equal((await requestGallery()).status, 404)
  assert.equal(lookupCount, 0)
  let signedIn = await router.fetch(new Request(origin + routes.login.action.href(), {
    method: 'POST',
    body: new URLSearchParams({ email: 'gallery-test@example.test', password: 'fixture-password' }),
  }))
  assert.equal(signedIn.status, 303)
  let cookie = signedIn.headers.getSetCookie()[0].split(';')[0]
  assert.equal((await requestGallery(cookie)).status, 200)
  assert.equal(lookupCount, 1)

  role = 'admin'
  let development = await requestGallery(cookie)
  assert.equal(development.status, 200)
  assert.equal(development.headers.get('Cache-Control'), 'private, no-store')
  assert.match(await development.text(), /Tensho UI gallery/)
  assert.equal(lookupCount, 2)

  let previousEnv = process.env.NODE_ENV
  try {
    process.env.NODE_ENV = 'production'
    assert.equal((await requestGallery(cookie)).status, 404)
    assert.equal(lookupCount, 2)
  } finally {
    if (previousEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = previousEnv
  }
})
