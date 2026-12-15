import { Session } from 'remix/session'
import type { Middleware } from 'remix/router'

import { streamHome } from '../actions/home-stream.ts'
import { pageLoadSignal } from '../data/backend.ts'
import { routes } from '../routes.ts'
import { getAccessToken } from './session.ts'

const pagePaths = [
  routes.home.href(),
  routes.library.index.href(),
  routes.profile.index.href(),
  routes.profile.edit.href(),
  routes.help.index.href(),
  routes.chat.show.href({ conversationId: 'route-param' }).replace('route-param', ':id'),
  routes.spj.review.href({ draftId: 'route-param' }).replace('route-param', ':id'),
].map(pathname => new URLPattern({ pathname }))

export const pageDelivery: Middleware = ({ request, get }, next) => {
  const session = get(Session)
  if (request.method !== 'GET' || !pagePaths.some(pattern => pattern.test(request.url)) ||
      !session || !getAccessToken(session)) return next()
  return streamHome(request, signal => pageLoadSignal.run(signal, () => Promise.resolve(next())))
}
