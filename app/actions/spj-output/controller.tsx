import { createController } from 'remix/router'

import { generateSpjOutput, getSpjOutputFile } from '../../data/spj-output.ts'
import { requireAuthFromSession } from '../../middleware/require-auth.ts'
import { routes } from '../../routes.ts'

const kinds = new Set(['xlsx', 'docx', 'pdf'])
const forwardedHeaders = ['Content-Type', 'Content-Disposition', 'Content-Length', 'Cache-Control']

export default createController(routes.spjOutput, {
  actions: {
    async generate({ session, params, request }) {
      let auth = requireAuthFromSession(session, routes.home.href())
      if (auth instanceof Response) return auth
      try {
        let upstream = await generateSpjOutput(auth, params.draftId, await request.json())
        let body = await upstream.text()
        return new Response(body, {
          status: upstream.status,
          headers: { 'Content-Type': upstream.headers.get('Content-Type') ?? 'application/json' },
        })
      } catch (error) {
        if (error instanceof SyntaxError) return Response.json({ error: 'Invalid JSON body.' }, { status: 400 })
        return Response.json({ error: error instanceof Error ? error.message : 'SPJ generation failed.' }, { status: 502 })
      }
    },

    async file({ session, params, url }) {
      let auth = requireAuthFromSession(session, routes.home.href())
      if (auth instanceof Response) return auth
      if (!kinds.has(params.kind)) return Response.json({ error: 'Output file not found.' }, { status: 404 })
      try {
        let upstream = await getSpjOutputFile(auth, params.outputId, params.kind as 'xlsx' | 'docx' | 'pdf')
        let headers = new Headers()
        for (let name of forwardedHeaders) {
          let value = upstream.headers.get(name)
          if (value) headers.set(name, value)
        }
        if (params.kind === 'pdf' && upstream.ok && headers.get('Content-Type') === 'application/pdf' &&
            url.searchParams.get('inline') === '1') {
          let disposition = headers.get('Content-Disposition') ?? 'attachment'
          headers.set('Content-Disposition', disposition.replace(/^attachment(?=;|$)/i, 'inline'))
        }
        return new Response(upstream.body, { status: upstream.status, headers })
      } catch (error) {
        return Response.json({ error: error instanceof Error ? error.message : 'Output download failed.' }, { status: 502 })
      }
    },
  },
})
