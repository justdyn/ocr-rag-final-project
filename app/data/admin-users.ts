import { backendFetch, type BackendFetchOptions } from './backend.ts'

export type AdminUser = {
  id: string
  name: string
  email: string
  role: string
  active: boolean
  profile_image_url: string | null
  created_at: number
  last_active_at: number | null
}

export type AdminUserPage = { items: AdminUser[]; total: number; page: number; limit: number }

export async function adminUsersRequest<T>(
  accessToken: string, suffix = '', options: BackendFetchOptions = {},
) {
  let response = await backendFetch('/api/admin/users' + suffix, { ...options, accessToken, quiet: true })
  let data = response.status === 204 ? null : await response.json()
  return response.ok
    ? { ok: true as const, status: response.status, data: data as T }
    : { ok: false as const, status: response.status, detail: typeof data?.detail === 'string' ? data.detail : null }
}
