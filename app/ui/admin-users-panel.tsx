import { clientEntry, on, type Handle } from 'remix/component'
import type { AdminUser, AdminUserPage } from '../data/admin-users.ts'
import { routes } from '../routes.ts'
import { SHELL_COPY } from '../utils/chat-shell-copy.ts'
import { totalPages } from '../utils/library-pagination.ts'
import { userInitials } from '../utils/user-initials.ts'
import { adminDate, AdminUserModal } from './admin-user-modals.tsx'
import { Icon } from './icons.tsx'
import { Alert } from './primitives/alert.tsx'
import { Badge } from './primitives/badge.tsx'
import { Button, focusRing } from './primitives/button.tsx'
import { Spinner } from './primitives/loading.tsx'
import { SearchField } from './primitives/search-field.tsx'
import { Tooltip } from './primitives/tooltip.tsx'

const copy = SHELL_COPY.adminUsers
const columns = ['name', 'role', 'email', 'last_active_at', 'created_at'] as const
const relative = new Intl.RelativeTimeFormat('id', { numeric: 'auto' })

function lastActive(seconds: number | null, now: number) {
  if (seconds === null) return '—'
  let age = Math.max(0, now - seconds)
  if (age < 60) return relative.format(-age, 'second')
  if (age < 3600) return relative.format(-Math.floor(age / 60), 'minute')
  if (age < 86400) return relative.format(-Math.floor(age / 3600), 'hour')
  return relative.format(-Math.floor(age / 86400), 'day')
}

export const AdminUsersPanel = clientEntry(import.meta.url, function AdminUsersPanel(
  handle: Handle<{ initialPage: AdminUserPage; viewerId: string }>,
) {
  let page = handle.props.initialPage
  let q = ''
  let order = new URLSearchParams({ order_by: 'created_at', direction: 'desc', page: '1', limit: String(page.limit) })
  let shownSort = new URLSearchParams(order)
  let count = page.total
  let loading = false
  let error = false
  let timer: ReturnType<typeof setTimeout>
  let request: AbortController | undefined
  let modal: { user?: AdminUser; opener: HTMLElement } | undefined
  handle.signal.addEventListener('abort', () => { clearTimeout(timer); request?.abort() }, { once: true })

  async function load(target: number) {
    clearTimeout(timer)
    request?.abort()
    let controller = new AbortController()
    request = controller
    loading = true
    error = false
    order.set('page', String(target))
    order.set('q', q)
    let query = new URLSearchParams(order)
    handle.update()
    try {
      let response = await fetch(routes.adminUsers.list.href() + '?' + query, {
        signal: controller.signal, redirect: 'error',
      })
      if (!response.ok) throw new Error()
      let next: AdminUserPage = await response.json()
      if (controller.signal.aborted) return
      let last = totalPages(next.total, next.limit)
      if (target > last) return void load(last)
      page = next
      shownSort = query
      if (!query.get('q')?.trim()) count = next.total
    } catch {
      if (!controller.signal.aborted) error = true
    } finally {
      if (!controller.signal.aborted) {
        loading = false
        handle.update()
      }
    }
  }

  function search(value: string) {
    q = value
    request?.abort()
    clearTimeout(timer)
    timer = setTimeout(() => void load(1), 300)
    handle.update()
  }

  function edit(event: MouseEvent, user?: AdminUser) {
    modal = { user, opener: event.currentTarget as HTMLElement }
    handle.update()
  }

  return () => {
    let now = Math.floor(Date.now() / 1000)
    let lastPage = totalPages(page.total, page.limit)
    return <section className="mx-auto w-full min-w-0 max-w-6xl px-oai-6 pb-oai-8">
      <div className="sticky top-0 z-10 bg-oai-bg-primary py-oai-4">
        <h1 className="mb-oai-4 flex items-baseline gap-oai-4 text-oai-web-heading-2">{copy.title}
          <span className="text-sm tabular-nums text-oai-text-secondary">{count}</span>
        </h1>
        <div className="flex items-center justify-between gap-oai-2">
          <SearchField borderless className="flex-1" value={q} label={copy.search} placeholder={copy.search}
            clearLabel={copy.clear} onInput={search} onEnter={() => void load(1)} onClear={() => { q = ''; void load(1) }} />
          <Button variant="primary" size="sm" onClick={event => edit(event)}>{copy.add}</Button>
        </div>
      </div>
      <div role="status" className="flex min-h-6 items-center gap-oai-2 text-sm text-oai-text-secondary">
        {loading && <><Spinner decorative />{copy.loading}</>}
      </div>
      {error && <Alert tone="error" title={copy.loadError} action={<Button onClick={() => void load(Number(order.get('page')))}>{copy.retry}</Button>} />}
      <div className="max-w-full overflow-x-auto" data-lenis-prevent="">
        <table className="w-full min-w-[42rem] text-start text-oai-web-body-sm" aria-label={copy.title} aria-busy={loading}>
          <thead className="text-oai-text-secondary"><tr>
            {columns.map(key => {
              let sorted = shownSort.get('order_by') === key
              let desc = shownSort.get('direction') === 'desc'
              return <th key={key} scope="col" className="px-oai-3 text-start"
                aria-sort={sorted ? desc ? 'descending' : 'ascending' : 'none'}>
                <button type="button" className={`inline-flex min-h-9 items-center gap-oai-2 whitespace-nowrap ${focusRing}`}
                  mix={on('click', () => {
                    order.set('direction', order.get('order_by') === key && order.get('direction') === 'asc' ? 'desc' : 'asc')
                    order.set('order_by', key)
                    void load(1)
                  })}>{copy[key]}<span aria-hidden="true" className={sorted ? desc ? '' : 'rotate-180' : 'invisible'}>
                  <Icon name="ChevronDown" size={12} /></span>
                </button>
              </th>
            })}
            <th scope="col"><span className="sr-only">{copy.actions}</span></th>
          </tr></thead>
          <tbody>{page.items.map(user => <tr key={user.id}
            className={`border-t border-oai-border ${user.active ? '' : 'text-oai-text-secondary'}`}>
            <td className="px-oai-3"><div className="flex items-center gap-oai-3">
              <span aria-hidden="true" className="grid size-[22px] shrink-0 place-items-center rounded-oai-full bg-oai-bg-tertiary text-xs">{userInitials(user)}</span>
              <bdi className="max-w-40 truncate" title={user.name}>{user.name}</bdi>
              {user.active && user.last_active_at !== null && now - user.last_active_at <= 180 &&
                <span role="img" aria-label={copy.online} className="size-2 shrink-0 rounded-oai-full bg-oai-accent-green" />}
              {!user.active && <Badge>{copy.inactive}</Badge>}
            </div></td>
            <td className="px-oai-3"><Button size="sm" variant="secondary" onClick={event => edit(event, user)}>{user.role}</Button></td>
            <td className="px-oai-3"><bdi className="block max-w-52 truncate" title={user.email}>{user.email}</bdi></td>
            <td className="whitespace-nowrap px-oai-3 tabular-nums">{lastActive(user.last_active_at, now)}</td>
            <td className="whitespace-nowrap px-oai-3 tabular-nums">{adminDate(user.created_at)}</td>
            <td><Tooltip id={`edit-user-${user.id}`} label={copy.edit} description={copy.edit}
              icon={<Icon name="Pencil" size={16} />} onClick={event => edit(event, user)} /></td>
          </tr>)}
          {!loading && !error && !page.items.length && <tr><td colSpan={6} className="py-oai-8 text-center">{copy.empty}</td></tr>}
          </tbody>
        </table>
      </div>
      <nav aria-label={copy.title} className="flex flex-wrap items-center justify-end gap-oai-4 border-t border-oai-border py-oai-4 text-sm">
        <span className="tabular-nums">{copy.page(page.page, lastPage)}</span>
        <Button variant="ghost" disabled={loading || page.page <= 1} onClick={() => void load(page.page - 1)}>{copy.previous}</Button>
        <Button variant="ghost" disabled={loading || page.page >= lastPage} onClick={() => void load(page.page + 1)}>{copy.next}</Button>
      </nav>
      {modal && <AdminUserModal {...modal} viewerId={handle.props.viewerId}
        onClose={() => { modal = undefined; handle.update() }}
        onSave={() => {
          modal = undefined
          void load(page.page)
          if (q.trim()) void fetch(routes.adminUsers.list.href() + '?limit=1', { signal: handle.signal }).then(async response => {
            if (response.ok) { count = (await response.json()).total; handle.update() }
          }).catch(() => {})
        }} />}
    </section>
  }
})
