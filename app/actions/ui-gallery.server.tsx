import { fetchCurrentUser } from '../data/auth.ts'
import { getAccessToken } from '../middleware/session.ts'
import { Document } from '../ui/document.tsx'
import { Gallery } from '../assets/ui-gallery.tsx'
import type { RouterTypes } from 'remix/router'

export async function renderGallery({ session, render }: RouterTypes['context']) {
  let headers = { 'Cache-Control': 'private, no-store' }
  let notFound = () => new Response('Not Found', { status: 404, headers })
  if (process.env.NODE_ENV === 'production') return notFound()
  let token = getAccessToken(session)
  if (!token) return notFound()
  let user = await fetchCurrentUser(token).catch(() => null)
  if (!user?.ok) return notFound()
  return render(<Document title="UI gallery · Tensho"><Gallery /></Document>, { headers })
}
