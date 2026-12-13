import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'

import { router } from '../../../router.ts'
import { routes } from '../../../routes.ts'
import { ACCESS_TOKEN_KEY, sessionCookie, sessionStorage } from '../../../middleware/session.ts'

const TOKEN = 'llm-config-test-token'
const secret = 'sk-test-plaintext-must-not-forward'
const envelope = {
  kid: 'rsa-test-v1', provider: 'openai-compatible', wrappedKey: 'wrapped',
  iv: 'iv', ciphertext: 'ciphertext', ts: 1, nonce: 'a'.repeat(32),
}
let forwarded: unknown
let forwardedRealIp: string | null = null
let publicKeyRealIp: string | null = null
let logs: unknown[][] = []
let originalFetch = globalThis.fetch
let originalLog = console.log
let originalProxyTrust = process.env.BFF_TRUST_PROXY_HEADERS

async function cookieHeader() {
  let session = await sessionStorage.read(null)
  session.set(ACCESS_TOKEN_KEY, TOKEN)
  let raw = await sessionStorage.save(session)
  assert.ok(raw)
  let cookie = await sessionCookie.serialize(JSON.stringify({ value: raw, expires: Date.now() + 60_000 }))
  return cookie.split(';')[0]!
}

before(() => {
  process.env.BFF_TRUST_PROXY_HEADERS = 'false'
  console.log = (...args: unknown[]) => { logs.push(args) }
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    let url = String(input)
    if (!new Headers(init?.headers).get('Authorization')?.includes(TOKEN)) {
      return Response.json({ detail: 'Unauthorized' }, { status: 401 })
    }
    if (url.endsWith('/api/admin/llm-config') && init?.method === 'PUT') {
      forwarded = JSON.parse(String(init.body))
      forwardedRealIp = new Headers(init.headers).get('X-Real-IP')
      return Response.json({ configured: true, has_key: true, api_key_last4: 'cret', key_suffix: 'cret', source: 'db' })
    }
    if (url.endsWith('/api/admin/llm-config/public-key')) {
      publicKeyRealIp = new Headers(init?.headers).get('X-Real-IP')
    }
    return Response.json({ kid: 'rsa-test-v1', publicKey: 'public', userId: 'admin-1' })
  }) as typeof fetch
})

after(() => {
  globalThis.fetch = originalFetch
  console.log = originalLog
  if (originalProxyTrust === undefined) delete process.env.BFF_TRUST_PROXY_HEADERS
  else process.env.BFF_TRUST_PROXY_HEADERS = originalProxyTrust
})

describe('LLM settings BFF', () => {
  it('forwards only the opaque envelope and suppresses backend diagnostics', async () => {
    logs = []
    let response = await router.fetch(new Request(
      `http://localhost${routes.settings.admin.llmConfig.put.href()}`,
      {
        method: 'PUT',
        headers: { Cookie: await cookieHeader(), 'Content-Type': 'application/json', 'X-Real-IP': '203.0.113.7' },
        body: JSON.stringify({ base_url: 'https://api.example/v1', api_key_envelope: envelope }),
      },
    ))
    assert.equal(response.status, 200)
    assert.deepEqual(forwarded, { base_url: 'https://api.example/v1', api_key_envelope: envelope })
    assert.equal(forwardedRealIp, null)
    assert.doesNotMatch(JSON.stringify(forwarded), /sk-test-plaintext/)
    assert.doesNotMatch(JSON.stringify(logs), /sk-test-plaintext|ciphertext/)
  })

  it('forwards independent OCR settings including false', async () => {
    let payload = { text_correction_enabled: true }
    let response = await router.fetch(new Request(
      `http://localhost${routes.settings.admin.llmConfig.put.href()}`,
      {
        method: 'PUT',
        headers: { Cookie: await cookieHeader(), 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    ))
    assert.equal(response.status, 200)
    assert.deepEqual(forwarded, payload)
  })


  it('rejects legacy plaintext input without forwarding it', async () => {
    forwarded = undefined
    let response = await router.fetch(new Request(
      `http://localhost${routes.settings.admin.llmConfig.put.href()}`,
      {
        method: 'PUT',
        headers: { Cookie: await cookieHeader(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: secret }),
      },
    ))
    assert.equal(response.status, 422)
    assert.equal(forwarded, undefined)
    assert.doesNotMatch(await response.text(), /sk-test-plaintext/)
  })

  it('does not trust browser supplied IP headers by default', async () => {
    let response = await router.fetch(new Request(
      `http://localhost${routes.settings.admin.llmConfigPublicKey.get.href()}`,
      { headers: { Cookie: await cookieHeader(), 'X-Real-IP': '203.0.113.8' } },
    ))
    assert.equal(response.status, 200)
    assert.equal(publicKeyRealIp, null)
  })

  it('forwards the gateway address only when BFF proxy trust is enabled', async () => {
    process.env.BFF_TRUST_PROXY_HEADERS = 'true'
    let response = await router.fetch(new Request(
      `http://localhost${routes.settings.admin.llmConfigPublicKey.get.href()}`,
      { headers: { Cookie: await cookieHeader(), 'X-Real-IP': '203.0.113.8, 10.0.0.2' } },
    ))
    assert.equal(response.status, 200)
    assert.equal(publicKeyRealIp, '203.0.113.8')
    process.env.BFF_TRUST_PROXY_HEADERS = 'false'
  })
})
