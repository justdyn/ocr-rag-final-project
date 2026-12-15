import adminUsersController from "./actions/admin/users/controller.tsx"
import { createRouter, type MiddlewareContext } from 'remix/router'
import { session } from 'remix/middleware/session'
import { staticFiles } from 'remix/middleware/static'

import { uploadFormData } from './middleware/form-data.ts'

import controller from './actions/controller.tsx'
import chatController from './actions/chat/controller.tsx'
import filesController from './actions/files/controller.tsx'
import helpController from './actions/help/controller.tsx'
import libraryController from './actions/library/controller.tsx'
import knowledgeController from './actions/knowledge/controller.tsx'
import knowledgeChatStreamController from './actions/knowledge/chat-stream/controller.tsx'
import loginController from './actions/login/controller.tsx'
import llmConfigController, { llmConfigPublicKeyController } from './actions/settings/admin/llm-config-controller.tsx'
import modelsController from './actions/models/controller.tsx'
import profileController from './actions/profile/controller.tsx'
import registerController from './actions/register/controller.tsx'
import settingsAccountController from './actions/settings/account-controller.tsx'
import settingsPasswordController from './actions/settings/password-controller.tsx'
import spjController from './actions/spj/controller.tsx'
import spjOutputController from './actions/spj-output/controller.tsx'
import { render } from './middleware/render.tsx'
import { pageDelivery } from './middleware/page-delivery.ts'
import { sessionCookie, sessionStorage } from './middleware/session.ts'
import { routes } from './routes.ts'

type AppContext = MiddlewareContext<
  [
    ReturnType<typeof uploadFormData>,
    ReturnType<typeof session>,
    ReturnType<typeof render>,
  ]
>

declare module 'remix/router' {
  interface RouterTypes {
    context: AppContext
  }
}

export const router = createRouter<AppContext>({
  middleware: [
    staticFiles('./public', { index: false }),
    uploadFormData(),
    session(sessionCookie, sessionStorage),
    pageDelivery,
    render(),
  ],
})

router.map(routes, controller)
router.map(routes.chat, chatController)
router.map(routes.models, modelsController)
router.map(routes.login, loginController)
router.map(routes.register, registerController)
router.map(routes.files, filesController)
router.map(routes.adminUsers, adminUsersController)
router.map(routes.library, libraryController)
router.map(routes.knowledge, knowledgeController)
router.map(routes.knowledge.chatStream, knowledgeChatStreamController)
router.map(routes.spj, spjController)
router.map(routes.spjOutput, spjOutputController)
router.map(routes.profile, profileController)
router.map(routes.help, helpController)
router.map(routes.settings.account, settingsAccountController)
router.map(routes.settings.password, settingsPasswordController)
router.map(routes.settings.admin.llmConfig, llmConfigController)
router.map(routes.settings.admin.llmConfigPublicKey, llmConfigPublicKeyController)
