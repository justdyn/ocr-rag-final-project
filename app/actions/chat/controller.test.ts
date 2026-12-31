/**
 * Path chat identity: /chat/:id hydrates; legacy ?conversation= redirects.
 */
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'

import { router } from '../../router.ts'
import { routes } from '../../routes.ts'

const MOCK_TOKEN = 'mock.jwt.token.for.chat.path'
const MOCK_USER = {
  id: 'user-1',
  email: 'ada@example.com',
  name: 'Ada',
  role: 'user',
}
const CONV = {
  id: '6aa355a0-8fc4-83ec-828c-c2faebcf9556',
  title: 'Research on RAG',
  knowledge_id: 'kb-1',
  created_at: 1,
  updated_at: 2,
}
const KB = {
  id: 'kb-1',
  name: 'Thesis Docs',
  description: null,
  meta: null,
  created_at: 1,
  updated_at: 1,
  file_ids: [] as string[],
  files: [] as unknown[],
}

let originalFetch = globalThis.fetch

function setCookieFromResponse(response: Response): string {
  let headers = response.headers as Headers & { getSetCookie?: () => string[] }
  let parts = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : []
  if (parts.length === 0) {
    let single = response.headers.get('set-cookie')
    if (single) parts = [single]
  }
  assert.ok(parts.length > 0, 'expected Set-Cookie on login success')
  return parts
    .map((part) => part.split(';')[0]!)
    .filter(Boolean)
    .join('; ')
}

before(() => {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    let url = String(input)
    let method = (init?.method ?? 'GET').toUpperCase()
    let body =
      typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, string>) : {}

    if (url.endsWith('/api/auth/login') && method === 'POST') {
      return Response.json({
        access_token: MOCK_TOKEN,
        token_type: 'bearer',
        user: { ...MOCK_USER, email: body.email },
      })
    }

    if (url.endsWith('/api/auth/me') && method === 'GET') {
      return Response.json({ ...MOCK_USER }, { status: 200 })
    }

    if (url.endsWith('/api/conversations/last') && method === 'GET') {
      return Response.json({
        knowledge_id: KB.id,
        knowledge_name: KB.name,
      })
    }

    if (url.endsWith(`/api/conversations/${CONV.id}`) && method === 'GET' && !url.includes('/messages')) {
      return Response.json(CONV)
    }

    if (url.match(/\/api\/conversations\/[^/]+$/) && method === 'GET') {
      return Response.json({ detail: 'Conversation not found' }, { status: 404 })
    }

    if (url.match(/\/api\/conversations\/[^/]+$/) && method === 'DELETE') {
      assert.equal((init?.headers as Headers).get('Authorization'), `Bearer ${MOCK_TOKEN}`)
      return url.endsWith(`/api/conversations/${CONV.id}`)
        ? new Response(null, { status: 204 })
        : Response.json({ detail: 'Conversation not found' }, { status: 404 })
    }
    if (url.match(/\/api\/conversations\/[^/]+$/) && method === 'PATCH') {
      assert.equal(method, 'PATCH')
      assert.equal(
        (init?.headers as Headers).get('Authorization'),
        `Bearer ${MOCK_TOKEN}`,
      )
      let title = typeof body.title === 'string' ? body.title.trim() : ''
      if (!title) {
        return Response.json({ detail: 'Title cannot be empty' }, { status: 400 })
      }
      if (url.endsWith(`/api/conversations/${CONV.id}`)) {
        return Response.json({ ...CONV, title, title_source: 'manual' })
      }
      return Response.json({ detail: 'Conversation not found' }, { status: 404 })
    }

    if (url.endsWith(`/api/conversations/${CONV.id}/messages`) && method === 'GET') {
      return Response.json([
        {
          id: 'msg-1',
          conversation_id: CONV.id,
          role: 'user',
          content: 'hello',
          sources: null,
          created_at: 1,
        },
      ])
    }

    if (url.endsWith(`/api/knowledge/${KB.id}`) && method === 'GET') {
      return Response.json(KB)
    }

    if (url.endsWith('/api/conversations') && method === 'GET') {
      return Response.json([
        {
          id: CONV.id,
          title: CONV.title,
          created_at: CONV.created_at,
          updated_at: CONV.updated_at,
        },
      ])
    }

    throw new Error(`Unexpected backend call in test: ${method} ${url}`)
  }) as typeof fetch
})

after(() => {
  globalThis.fetch = originalFetch
})

async function loginCookie(): Promise<string> {
  let login = await router.fetch(
    new Request('http://localhost' + routes.login.action.href(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        email: MOCK_USER.email,
        password: 'password123',
      }),
    }),
  )
  assert.equal(login.status, 303)
  return setCookieFromResponse(login)
}

describe('GET /chat/:conversationId', () => {
  it('renders the shell for an owned conversation', async () => {
    let cookie = await loginCookie()
    let response = await router.fetch(
      new Request(
        'http://localhost' + routes.chat.show.href({ conversationId: CONV.id }),
        { headers: { cookie } },
      ),
    )
    assert.equal(response.status, 200)
    let html = await response.text()
    assert.match(html, /hello/)
    let header = html.match(/<header\b[^>]*>[\s\S]*?<\/header>/g)?.find((part) => part.includes('aria-label="Page title"'))
    assert.match(header ?? '', /title="Research on RAG"/)
    assert.doesNotMatch(header ?? '', /Selected model|Search models/)
    const importMap = html.match(/<script\b[^>]*type="importmap"[^>]*>([^<]*)<\/script>/)?.[1]
    assert.ok(importMap, 'expected a browser import map')
    assert.match(importMap, /"lenis"\s*:\s*"\/assets\//)
    assert.doesNotMatch(importMap, /"(?:lucide|@openai\/apps-sdk-ui|react(?:-dom)?)(?:\/[^"]*)?"\s*:/)
  })

  it('returns 404 when the conversation is missing', async () => {
    let cookie = await loginCookie()
    let response = await router.fetch(
      new Request(
        'http://localhost' +
          routes.chat.show.href({ conversationId: 'missing-id' }),
        { headers: { cookie } },
      ),
    )
    assert.equal(response.status, 404)
  })

  it('redirects anonymous users to login', async () => {
    let response = await router.fetch(
      new Request(
        'http://localhost' + routes.chat.show.href({ conversationId: CONV.id }),
      ),
    )
    assert.equal(response.status, 303)
    let location = response.headers.get('Location') ?? ''
    assert.ok(location.includes(routes.login.index.href()))
  })
})

describe('PATCH /chat/:conversationId rename', () => {
  it('proxies the rename with the bearer token and passes the upstream summary through', async () => {
    let cookie = await loginCookie()
    let response = await router.fetch(
      new Request(
        'http://localhost' + routes.chat.rename.href({ conversationId: CONV.id }),
        {
          method: 'PATCH',
          headers: { cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: '  Renamed Thread  ' }),
        },
      ),
    )
    assert.equal(response.status, 200)
    let summary = (await response.json()) as { title: string; title_source: string }
    assert.equal(summary.title, 'Renamed Thread')
    assert.equal(summary.title_source, 'manual')
  })

  it('rejects an empty or whitespace title locally with 400', async () => {
    let cookie = await loginCookie()
    let response = await router.fetch(
      new Request(
        'http://localhost' + routes.chat.rename.href({ conversationId: CONV.id }),
        {
          method: 'PATCH',
          headers: { cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: '   ' }),
        },
      ),
    )
    assert.equal(response.status, 400)
    let payload = (await response.json()) as { error?: string; detail?: string }
    assert.ok(payload.error, 'expected local BFF 400, not upstream passthrough')
  })

  it('passes upstream 404 through for missing or not-owned conversations', async () => {
    let cookie = await loginCookie()
    let response = await router.fetch(
      new Request(
        'http://localhost' +
          routes.chat.rename.href({ conversationId: 'missing-id' }),
        {
          method: 'PATCH',
          headers: { cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'x' }),
        },
      ),
    )
    assert.equal(response.status, 404)
  })
})

describe('DELETE /chat/:conversationId', () => {
  it('forwards the bearer token and passes 204 and 404 through', async () => {
    let cookie = await loginCookie()
    for (let [conversationId, status] of [[CONV.id, 204], ['missing-id', 404]] as const) {
      let response = await router.fetch(new Request(
        'http://localhost' + routes.chat.delete.href({ conversationId }),
        { method: 'DELETE', headers: { cookie } },
      ))
      assert.equal(response.status, status)
    }
  })
})

it('renders the signed-in home header with only the sidebar toggle', async () => {
  let originalName = MOCK_USER.name
  MOCK_USER.name = '<b>x</b>'
  try {
    let cookie = await loginCookie()
    let response = await router.fetch(
      new Request('http://localhost' + routes.home.href(), { headers: { cookie } }),
    )
    assert.equal(response.status, 200)
    let html = await response.text()
    let header = html.match(/<header\b[^>]*>[\s\S]*?<\/header>/g)?.find((part) =>
      part.includes('aria-label="Page title"'),
    )
    assert.match(header ?? '', /aria-label="Open sidebar"/)
    assert.doesNotMatch(header ?? '', /New chat|Selected model|Search models/)
    assert.match(
      html,
      /<h1 id="home-heading"[^>]*>[^<]*(?:What's on your mind|Back at it|Where should we start|Ready when you are|What are we working on today|Good to see you|Let's get to work|How can I help),? &lt;b&gt;x&lt;\/b&gt;[?.]/,
    )
    assert.doesNotMatch(html, /<h1 id="home-heading"[^>]*>[^<]*<b>x<\/b>/)
  } finally {
    MOCK_USER.name = originalName
  }
})

describe('legacy ?conversation= on home', () => {
  it('redirects to /chat/:id', async () => {
    let cookie = await loginCookie()
    let response = await router.fetch(
      new Request(
        `http://localhost${routes.home.href()}?conversation=${CONV.id}`,
        { headers: { cookie } },
      ),
    )
    assert.equal(response.status, 303)
    assert.equal(
      response.headers.get('Location'),
      routes.chat.show.href({ conversationId: CONV.id }),
    )
  })
})

it('renders the sidebar preference and separator in the initial chat HTML', async () => {
  const session = await loginCookie()
  for (const url of [routes.home.href(), routes.chat.show.href({ conversationId: CONV.id })]) {
    const response = await router.fetch(new Request('http://localhost' + url, {
      headers: { cookie: session + '; tensho_sidebar=w%3D340%3Bc%3D0' },
    }))
    assert.equal(response.status, 200)
    const html = await response.text()
    assert.match(html, /data-sidebar-collapsed="false"[^>]*--sidebar-w:\s*340px/)
    const separator = html.match(/<div role="separator"[^>]+>/)?.[0] ?? ''
    assert.match(separator, /aria-label="Resize sidebar"/)
    assert.match(separator, /aria-orientation="vertical"/)
    assert.match(separator, /aria-valuenow="340"/)
  }
})
