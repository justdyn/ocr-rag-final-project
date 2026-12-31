/** SPJ review page, authenticated draft actions, and streamed packages. */
import { createController } from 'remix/router'

import { FilesApiError } from '../../data/files.ts'
import { getConversationMessages } from '../../data/chat.ts'
import {
  confirmSpjDraft,
  createSpjDraft,
  exportSpjDraft,
  getSpjDraft,
  openSpjDraft,
  patchSpjDraft,
  reextractSpjDraft,
  suggestSpjRevision,
} from '../../data/spj.ts'
import { loadChatShellServerContext } from '../../data/shell-context.ts'
import { requireAuthFromSession } from '../../middleware/require-auth.ts'
import { routes } from '../../routes.ts'
import { AppShellPage } from '../../ui/app-shell-page.tsx'
import { SpjReviewPanel, type SpjDraftSerializable } from '../../ui/spj-review-panel.tsx'
import { SHELL_COPY } from '../../utils/chat-shell-copy.ts'

function asErrorResponse(error: unknown, fallback: string): Response {
  if (error instanceof FilesApiError && error.status <= 503) {
    return Response.json({ error: error.message }, { status: error.status })
  }
  let message = error instanceof Error ? error.message : fallback
  return Response.json({ error: message }, { status: 502 })
}

export default createController(routes.spj, {
  actions: {
    async create({ session, params }) {
      let auth = requireAuthFromSession(session, routes.home.href())
      if (auth instanceof Response) return auth

      try {
        let draft = await createSpjDraft(auth, params.knowledgeId)
        return Response.json(draft)
      } catch (error) {
        return asErrorResponse(error, 'Draft create failed.')
      }
    },

    async open({ session, params }) {
      let auth = requireAuthFromSession(session, routes.home.href())
      if (auth instanceof Response) return auth

      try {
        return Response.json(await openSpjDraft(auth, params.conversationId))
      } catch (error) {
        return asErrorResponse(error, 'Draft lookup failed.')
      }
    },

    async show({ session, params }) {
      let auth = requireAuthFromSession(session, routes.home.href())
      if (auth instanceof Response) return auth

      try {
        let draft = await getSpjDraft(auth, params.draftId)
        return Response.json(draft)
      } catch (error) {
        return asErrorResponse(error, 'Draft lookup failed.')
      }
    },

    async confirm({ session, params, request }) {
      let auth = requireAuthFromSession(session, routes.home.href())
      if (auth instanceof Response) return auth

      try {
        let draft = await confirmSpjDraft(auth, params.draftId, request.headers.get('X-SPJ-Revision'))
        return Response.json(draft)
      } catch (error) {
        return asErrorResponse(error, 'Draft confirm failed.')
      }
    },

    async suggest({ session, params, request }) {
      let auth = requireAuthFromSession(session, routes.home.href())
      if (auth instanceof Response) return auth

      try {
        return Response.json(await suggestSpjRevision(auth, params.draftId, await request.json()))
      } catch (error) {
        return asErrorResponse(error, 'Usulan revisi gagal dimuat.')
      }
    },

    async reextract({ session, params, request }) {
      let auth = requireAuthFromSession(session, routes.home.href())
      if (auth instanceof Response) return auth

      try {
        return Response.json(await reextractSpjDraft(auth, params.draftId, await request.json()))
      } catch (error) {
        return asErrorResponse(error, 'Nota gagal dibaca ulang.')
      }
    },

    async update({ session, params, request }) {
      let auth = requireAuthFromSession(session, routes.home.href())
      if (auth instanceof Response) return auth

      try {
        let body = await request.json()
        let draft = await patchSpjDraft(auth, params.draftId, body)
        return Response.json(draft)
      } catch (error) {
        return asErrorResponse(error, 'Draft update failed.')
      }
    },

    async exportDraft({ session, params, request }) {
      let auth = requireAuthFromSession(session, routes.home.href())
      if (auth instanceof Response) return auth

      try {
        let upstream = await exportSpjDraft(auth, params.draftId, new URL(request.url).search)
        if (!upstream.ok) {
          // Error bodies are tiny JSON (409 gate, 404 owner miss) — buffer and
          // pass status/body through untouched.
          let detail = await upstream.text()
          return new Response(detail, {
            status: upstream.status,
            headers: {
              'Content-Type':
                upstream.headers.get('Content-Type') ?? 'application/json',
            },
          })
        }
        let headers = new Headers({ 'Cache-Control': 'private, no-store' })
        for (let name of ['Content-Type', 'Content-Disposition', 'Content-Length', 'X-SPJ-Revision']) {
          let value = upstream.headers.get(name)
          if (value) headers.set(name, value)
        }
        return new Response(upstream.body, { headers })
      } catch (error) {
        return asErrorResponse(error, 'Draft export failed.')
      }
    },

    async review({ session, params, render }) {
      let auth = requireAuthFromSession(session, routes.home.href())
      if (auth instanceof Response) return auth

      let draft: Awaited<ReturnType<typeof getSpjDraft>>
      try {
        draft = await getSpjDraft(auth, params.draftId)
      } catch (error) {
        if (error instanceof FilesApiError && error.status === 404) {
          return new Response('Not Found', { status: 404 })
        }
        return asErrorResponse(error, 'Draft lookup failed.')
      }

      let shell = await loadChatShellServerContext(auth, {
        preferredKnowledgeId: draft.knowledge_id,
        hydrateChat: false,
      })
      let messages = draft.conversation_id
        ? (await getConversationMessages(auth, draft.conversation_id).catch(() => null)) ?? []
        : []
      let outputs = messages.flatMap((message) => message.spj_output ? [message.spj_output] : [])

      let initialDraft: SpjDraftSerializable = {
        id: draft.id,
        knowledge_id: draft.knowledge_id,
        conversation_id: draft.conversation_id,
        fields: draft.fields as SpjDraftSerializable['fields'],
        document_total_computed: draft.document_total_computed,
        confirmed: draft.confirmed,
        revision: draft.revision,
        spby_default_mak: draft.spby_default_mak,
        spby_summaries: draft.spby_summaries,
      }

      return render(
        <AppShellPage
          title="SPJ Review"
          pageTitle={SHELL_COPY.spjReviewTitle}
          trailingActionHref={draft.conversation_id
            ? routes.chat.show.href({ conversationId: draft.conversation_id })
            : routes.home.href()}
          trailingActionLabel="Close SPJ review"
          trailingActionIcon="X"
          authenticated
          activeNav="chat"
          activeKnowledgeId={shell.activeKnowledgeId}
          activeConversationId={draft.conversation_id ?? null}
          conversations={shell.conversations}
          userName={shell.userName}
          userEmail={shell.userEmail}
          userRole={shell.userRole}
          userProfileImageUrl={shell.userProfileImageUrl}
        >
          <SpjReviewPanel initialDraft={initialDraft} outputs={outputs} />
        </AppShellPage>,
      )
    },
  },
})
