import { createController } from 'remix/router'
import { adminUsersRequest, type AdminUserPage } from '../../../data/admin-users.ts'
import { loadChatShellServerContext } from '../../../data/shell-context.ts'
import { requireAuthFromSession } from '../../../middleware/require-auth.ts'
import { routes } from '../../../routes.ts'
import { AdminUsersPanel } from '../../../ui/admin-users-panel.tsx'
import { AppShellPage } from '../../../ui/app-shell-page.tsx'
import { SHELL_COPY } from '../../../utils/chat-shell-copy.ts'

function jsonResult(result: Awaited<ReturnType<typeof adminUsersRequest>>) {
  let headers = { 'Cache-Control': 'no-store' }
  if (result.status === 204) return new Response(null, { status: 204, headers })
  return Response.json(result.ok ? result.data : { detail: result.detail }, { status: result.status, headers })
}

async function mutate(token: string, request: Request, suffix: string) {
  let body
  try { body = await request.json() }
  catch { return Response.json({ detail: null }, { status: 400 }) }
  return jsonResult(await adminUsersRequest(token, suffix, { method: request.method, body }))
}

export default createController(routes.adminUsers, {
  actions: {
    async index({ session, render }) {
      let token = requireAuthFromSession(session, routes.adminUsers.index.href())
      if (token instanceof Response) return token
      let initial = await adminUsersRequest<AdminUserPage>(token)
      if (!initial.ok) return jsonResult(initial)
      let shell = await loadChatShellServerContext(token, { hydrateChat: false })
      if (shell.userRole !== 'admin') return new Response(null, { status: 404 })
      let title = SHELL_COPY.adminUsers.title
      return render(<AppShellPage {...shell} authenticated title={title} pageTitle={title} activeNav="admin-users">
        <AdminUsersPanel initialPage={initial.data} viewerId={shell.userId} />
      </AppShellPage>)
    },
    async list({ session, request }) {
      let token = requireAuthFromSession(session)
      if (token instanceof Response) return token
      let query = new URLSearchParams(new URL(request.url).search)
      for (let key of [...query.keys()]) {
        if (!['q', 'order_by', 'direction', 'page', 'limit'].includes(key)) query.delete(key)
      }
      return jsonResult(await adminUsersRequest(token, '?' + query))
    },
    async create({ session, request }) {
      let token = requireAuthFromSession(session)
      return token instanceof Response ? token : mutate(token, request, '')
    },
    async update({ session, request, params }) {
      let token = requireAuthFromSession(session)
      return token instanceof Response ? token : mutate(token, request, '/' + encodeURIComponent(params.userId))
    },
    async password({ session, request, params }) {
      let token = requireAuthFromSession(session)
      return token instanceof Response ? token : mutate(token, request, '/' + encodeURIComponent(params.userId) + '/password')
    },
  },
})
