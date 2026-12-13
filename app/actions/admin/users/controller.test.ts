import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ACCESS_TOKEN_KEY, sessionCookie, sessionStorage } from '../../../middleware/session.ts'
import { router } from '../../../router.ts'
import { routes } from '../../../routes.ts'

async function cookie(role: string) {
  let session = await sessionStorage.read(null)
  session.set(ACCESS_TOKEN_KEY, role)
  let value = await sessionStorage.save(session)
  return (await sessionCookie.serialize(JSON.stringify({ value, expires: Date.now() + 60_000 }))).split(';')[0]!
}

test('admin user page and JSON routes enforce access and render the table', async context => {
  let expectedQuery = ''
  context.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    let url = new URL(String(input))
    let role = new Headers(init?.headers).get('Authorization')?.split(' ')[1]
    if (url.pathname === '/api/admin/users') {
      if (role !== 'admin') return Response.json({ detail: 'Not found' }, { status: 404 })
      if (init?.method === 'POST') return Response.json({ detail: 'Email already registered' }, { status: 409 })
      if (expectedQuery) assert.equal(url.search, expectedQuery)
      return Response.json({ items: [{
        name: 'Budi Staf', role: 'user', email: 'budi@example.com', id: 'budi', active: false,
        created_at: 1797000000, last_active_at: null, profile_image_url: null,
      }], total: 21, page: 1, limit: 20 })
    }
    if (url.pathname === '/api/auth/me') return Response.json({ id: 'viewer', role, name: 'Viewer', email: 'viewer@example.com' })
    if (url.pathname === '/api/conversations/last') return Response.json(null)
    if (url.pathname === '/api/conversations') return Response.json([])
    throw new Error('Unexpected backend route')
  })
  let index = 'http://localhost' + routes.adminUsers.index.href()
  let anonymous = await router.fetch(new Request(index))
  assert.equal(anonymous.status, 303)
  assert.match(anonymous.headers.get('Location')!, /^\/login/)
  assert.equal((await router.fetch(new Request(index, { headers: { Cookie: await cookie('user') } }))).status, 404)

  let Cookie = await cookie('admin')
  let page = await router.fetch(new Request(index, { headers: { Cookie } }))
  assert.equal(page.status, 200)
  let html = await page.text()
  assert.match(html, /Budi Staf/)
  assert.match(html, /Nonaktif/)
  assert.match(html, /aria-sort="descending"/)
  assert.match(html, /Halaman 1 dari 2/)
  assert.match(html, /Tambah pengguna/)

  expectedQuery = '?q=budi&order_by=name&direction=asc&page=2'
  let list = await router.fetch(new Request('http://localhost' + routes.adminUsers.list.href() + expectedQuery, { headers: { Cookie } }))
  assert.equal(list.status, 200)
  let conflict = await router.fetch(new Request('http://localhost' + routes.adminUsers.create.href(), {
    method: 'POST', headers: { Cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'budi@example.com' }),
  }))
  assert.equal(conflict.status, 409)
  assert.deepEqual(await conflict.json(), { detail: 'Email already registered' })
})
