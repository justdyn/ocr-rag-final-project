/**
 * Settings Admin LLM Config — thin JSON proxy to FastAPI /api/admin/llm-config.
 * Never hydrates plaintext keys into HTML or logs (styleguide §3.5, FR-14).
 * Controllers stay thin: parse, call backend, return Response (styleguide §2.4).
 */
import { createController } from 'remix/router'

import { backendFetch } from '../../../data/backend.ts'
import { requireAuthFromSession } from '../../../middleware/require-auth.ts'
import { routes } from '../../../routes.ts'

function trustedProxyIp(request: Request): string | undefined {
  if (!['1', 'true', 'yes', 'on'].includes(process.env.BFF_TRUST_PROXY_HEADERS?.toLowerCase() ?? '')) return
  return request.headers.get('x-real-ip')?.split(',', 1)[0]?.trim() || undefined
}

// Response shape matches FastAPI LlmConfigResponse
type LlmConfigResponse = {
  text_correction_enabled: boolean
  configured: boolean
  key_suffix: string | null
  has_key: boolean
  api_key_last4: string | null
  provider: string | null
  base_url: string | null
  default_model: string | null
  source: 'db' | 'env'
  updated_at: number | null
}

// The key is always an opaque envelope; null clears the configured override.
type LlmConfigPutRequest = {
  api_key_envelope?: Record<string, unknown> | null
  base_url?: string
  model?: string
  text_correction_enabled?: boolean
}

async function readJsonBody(request: Request): Promise<unknown> {
  try {
    let bytes = await request.arrayBuffer()
    if (bytes.byteLength > 16 * 1024) return null
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return null
  }
}

export default createController(routes.settings.admin.llmConfig, {
  actions: {
    async get({ session }) {
      let auth = requireAuthFromSession(session)
      if (auth instanceof Response) return auth

      let response = await backendFetch('/api/admin/llm-config', {
        method: 'GET',
        accessToken: auth,
        quiet: true,
      })

      if (!response.ok) {
        // Non-admin gets 404 from FastAPI — pass through
        return Response.json(
          { error: 'Not found' },
          { status: response.status },
        )
      }

      let body = (await response.json()) as LlmConfigResponse
      // Never log the full response — key_suffix is already masked
      return Response.json(body)
    },

    async put({ request, session }) {
      let auth = requireAuthFromSession(session)
      if (auth instanceof Response) return auth

      let body = (await readJsonBody(request)) as LlmConfigPutRequest | null
      if (!body) {
        return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
      }
      if (typeof body !== 'object' || Array.isArray(body)) {
        return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
      }
      if ('api_key' in body) {
        return Response.json({ error: 'Plaintext API keys are not accepted' }, { status: 422 })
      }

      // Forward only provided fields; undefined = omit (preserve existing)
      // Empty string = clear override (FastAPI handles this)
      let payload: LlmConfigPutRequest = {}
      if (body.api_key_envelope !== undefined) payload.api_key_envelope = body.api_key_envelope
      if (body.base_url !== undefined) payload.base_url = body.base_url
      if (body.model !== undefined) payload.model = body.model
      if (body.text_correction_enabled !== undefined) payload.text_correction_enabled = body.text_correction_enabled

      let clientIp = trustedProxyIp(request)
      let response = await backendFetch('/api/admin/llm-config', {
        method: 'PUT',
        body: payload,
        accessToken: auth,
        headers: clientIp ? { 'X-Real-IP': clientIp } : undefined,
        quiet: true,
      })

      if (!response.ok) {
        // 403 for non-admin, 422 for validation errors — pass through
        return Response.json({ error: 'Unable to save LLM settings' }, { status: response.status })
      }

      let result = (await response.json()) as LlmConfigResponse
      // Never log the full response
      return Response.json(result)
    },
  },
})

export const llmConfigPublicKeyController = createController(
  routes.settings.admin.llmConfigPublicKey,
  {
    actions: {
      async get({ request, session }) {
        let auth = requireAuthFromSession(session)
        if (auth instanceof Response) return auth
        let clientIp = trustedProxyIp(request)
        let response = await backendFetch('/api/admin/llm-config/public-key', {
          method: 'GET',
          accessToken: auth,
          headers: clientIp ? { 'X-Real-IP': clientIp } : undefined,
          quiet: true,
        })
        if (!response.ok) {
          return Response.json({ error: 'Unable to load encryption key' }, { status: response.status })
        }
        return Response.json(await response.json())
      },
    },
  },
)
