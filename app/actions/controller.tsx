import { createController } from 'remix/router'
import { redirect } from 'remix/response/redirect'

import { assetServer } from '../assets.ts'
import { loadChatShellServerContext } from '../data/shell-context.ts'
import { logoutUser } from '../data/auth.ts'
import { getAccessToken, clearAccessToken } from '../middleware/session.ts'
import { HomePage } from './home-page.tsx'
import { renderGallery } from './ui-gallery.server.tsx'
import { routes } from '../routes.ts'
import { loginHref } from '../utils/login-href.ts'
import { homeGreeting } from '../utils/home-greeting.ts'

export default createController(routes, {
  actions: {
    uiGallery: renderGallery,
    async assets(context) {
      return (
        (await assetServer.fetch(context.request)) ?? new Response('Not Found', { status: 404 })
      )
    },

    async home({ session, render, request }) {
      let token = getAccessToken(session)
      if (!token) {
        // Anonymous home is the onboarding splash (`?welcome=1`). Direct /login is the form.
        return redirect(loginHref({ welcome: true }), 303)
      }

      let url = new URL(request.url)
      let legacyConversation = url.searchParams.get('conversation')
      if (legacyConversation) {
        return redirect(
          routes.chat.show.href({ conversationId: legacyConversation }),
          303,
        )
      }

      let renderPage = async () => {
        let shell = await loadChatShellServerContext(token, {
          hydrateChat: true,
          requireAccount: !request.headers.has('X-Remix-Frame') &&
            [null, 'document'].includes(request.headers.get('Sec-Fetch-Dest')),
        })

        return render(
          <HomePage
            title="Chat · Tensho"
            authenticated
            activeNav="chat"
            activeKnowledgeId={shell.activeKnowledgeId}
            chatKnowledgeId={shell.chatKnowledgeId}
            chatKnowledgeName={shell.chatKnowledgeName}
            activeConversationId={shell.activeConversationId}
            initialConversationTitle={shell.initialConversationTitle}
            conversations={shell.conversations}
            initialMessages={shell.initialMessages}
            homeGreeting={homeGreeting({
              displayName: shell.userName,
              userId: shell.userId,
              dateKey: new Date().toISOString().slice(0, 10),
            })}
            userName={shell.userName}
            userEmail={shell.userEmail}
            userRole={shell.userRole}
            userProfileImageUrl={shell.userProfileImageUrl}
          />,
        )
      }

      return renderPage()
    },

    async logout({ session }) {
      await logoutUser()
      clearAccessToken(session)
      return redirect(loginHref(), 303)
    },
  },
})
