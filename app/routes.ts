import { del, form, get, patch, post, put, route } from 'remix/routes'

export const routes = route({
  assets: get('/assets/*path'),
  uiGallery: get('/_ui'),
  home: '/',
  // Conversation identity — path param is canonical (not ?conversation=).
  chat: route('chat', {
    show: get(':conversationId'),
    rename: patch(':conversationId'),
    delete: del(':conversationId'),
  }),
  // Generalist LLM catalog proxy (auth; server LLM_* key).
  models: route({
    list: get('/models'),
  }),
  login: form('login'),
  register: form('register'),
  logout: post('logout'),
  // Owner file browser (hybrid Library) — RAG still chat-KB-scoped.
  adminUsers: route({
    index: get("/admin/users"),
    list: get("/admin/users/list"),
    create: post("/admin/users"),
    update: patch("/admin/users/:userId"),
    password: post("/admin/users/:userId/password"),
  }),
  library: route({
    index: get('/library'),
  }),
  // Profile page (Phase B) — GET page, POST name, POST password change, avatar.
  profile: route({
    index: get('/profile'),
    edit: get('/profile/edit'),
    updateName: post('/profile'),
    updatePassword: post('/profile/password'),
    avatar: get('/profile/avatar'),
    uploadAvatar: post('/profile/avatar'),
  }),
  // Help page (Phase B) — static FAQ.
  help: route({
    index: get('/help'),
  }),
  // Settings/admin JSON proxies (Phase B) — never hydrate plaintext keys.
  settings: route('settings', {
    account: route({ post: post('/account') }),
    password: route({ post: post('/password') }),
    admin: route('admin', {
      llmConfig: route({
        get: get('/llm-config'),
        put: put('/llm-config'),
      }),
      llmConfigPublicKey: route({ get: get('/llm-config/public-key') }),
    }),
  }),
  // Upload/status/list BFF; GET index redirects to Library.
  files: route('files', {
    index: get('/'),
    list: get('list'),
    upload: post('upload'),
    status: get(':fileId/status'),
    // SPJ fields JSON (Phase A3 proxy; ownership + 404 enforced upstream).
    fields: get(':fileId/fields'),
    // Raw blob proxy for attachment thumbnails/modals (ownership enforced upstream).
    content: get(':fileId/content'),
    preview: get(':fileId/preview'),
    destroy: del(':fileId'),
  }),
  // SPJ drafts, review, and package exports.
  spj: route('spj', {
    create: post('knowledge/:knowledgeId/draft'),
    open: post('chat/:conversationId/draft'),
    show: get('drafts/:draftId'),
    confirm: post('drafts/:draftId/confirm'),
    exportDraft: get('drafts/:draftId/export'),
    review: get('drafts/:draftId/review'),
    update: patch('drafts/:draftId'),
    suggest: post('drafts/:draftId/suggest'),
    reextract: post('drafts/:draftId/reextract'),
  }),
  spjOutput: route({
    generate: post('/api/spj/drafts/:draftId/generate'),
    file: get('/api/spj/outputs/:outputId/files/:kind'),
  }),
  // Create/addFile/chat BFF for implicit per-chat KB; GET index/show redirect (no management UI).
  knowledge: route('knowledge', {
    index: get('/'),
    create: post('create'),
    show: get(':knowledgeId'),
    addFile: post(':knowledgeId/files'),
    chatStream: route({
      completions: post(':knowledgeId/chat'),
    }),
  }),
})
