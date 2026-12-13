import { on, ref, type Handle } from 'remix/component'
import type { AdminUser } from '../data/admin-users.ts'
import { routes } from '../routes.ts'
import { SHELL_COPY } from '../utils/chat-shell-copy.ts'
import { userInitials } from '../utils/user-initials.ts'
import { Alert } from './primitives/alert.tsx'
import { Button } from './primitives/button.tsx'
import { Dialog } from './primitives/dialog.tsx'
import { fieldStyle } from './primitives/form-controls.tsx'

const copy = SHELL_COPY.adminUsers
const date = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
export function adminDate(seconds: number) { return date.format(seconds * 1000) }

type Props = { user?: AdminUser; viewerId: string; opener: HTMLElement; onClose: () => void; onSave: () => void }

export function AdminUserModal(handle: Handle<Props>) {
  let active = handle.props.user?.active ?? true
  let role = handle.props.user?.role ?? 'user'
  let confirm = false
  let visible = false
  let busy = false
  let error = ''
  let input: HTMLInputElement
  let toggle: HTMLInputElement
  let cancel: HTMLButtonElement

  async function submit(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault()
    if (busy || confirm) return
    let { user, onSave } = handle.props
    let form = new FormData(event.currentTarget)
    let password = String(form.get('password') ?? '')
    let payload = {
      name: form.get('name'), email: form.get('email'),
      role: form.get('role') ?? undefined,
    }
    busy = true
    error = ''
    handle.update()
    let profileSaved = false
    try {
      let response = await fetch(user ? routes.adminUsers.update.href({ userId: user.id }) : routes.adminUsers.create.href(), {
        method: user ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(user ? { ...payload, active } : { ...payload, password }),
        redirect: 'error',
      })
      if (!response.ok) {
        let { detail } = await response.json()
        error = detail === 'Email already registered' ? copy.duplicate
          : response.status === 409 && typeof detail === 'string' ? detail : copy.saveError
        return
      }
      if (user && password) {
        profileSaved = true
        let reset = await fetch(routes.adminUsers.password.href({ userId: user.id }), {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ new_password: password }), redirect: 'error',
        })
        if (!reset.ok) {
          error = copy.passwordError
          return
        }
      }
      if (!handle.signal.aborted) onSave()
    } catch {
      error = profileSaved ? copy.passwordError : copy.saveError
    } finally {
      busy = false
      if (!handle.signal.aborted) handle.update()
    }
  }

  function endConfirmation(deactivate: boolean) {
    if (deactivate) active = false
    confirm = false
    handle.update()
    handle.queueTask(() => toggle?.focus())
  }

  return () => {
    let { user, viewerId, opener, onClose } = handle.props
    let own = user?.id === viewerId
    return <Dialog id="admin-user-dialog" title={user ? copy.edit : copy.add} opener={opener}
      onClose={onClose} closeLabel={copy.close} headerClose>
      {confirm && user && <section className="grid gap-oai-4">
        <h3 className="font-semibold">{copy.confirm(user.name)}</h3>
        <p>{copy.consequence}</p>
        <div className="flex justify-end gap-oai-4">
          <Button variant="ghost" mix={ref(node => { cancel = node; cancel.focus() })}
            onClick={() => endConfirmation(false)}>{copy.cancel}</Button>
          <Button variant="danger" onClick={() => endConfirmation(true)}>{copy.deactivate}</Button>
        </div>
      </section>}
      <form method="post" hidden={confirm} className={confirm ? 'hidden' : 'grid gap-oai-6'}
        mix={on('submit', submit)}>
        {user && <div className="flex items-center gap-oai-6">
          <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-oai-full bg-oai-bg-tertiary">{userInitials(user)}</span>
          <div className="min-w-0 break-words"><p className="font-semibold">{user.name}</p>
            <p className="text-sm text-oai-text-secondary">{copy.createdOn(adminDate(user.created_at))}</p></div>
        </div>}
        {error && <Alert tone="error" title={error} />}
        <fieldset disabled={busy} className="grid gap-oai-4">
          <label className="grid gap-oai-2 text-sm text-oai-text-secondary">{copy.role}
            <select className={fieldStyle} name="role" value={role} disabled={own} mix={on('change', event => { role = event.currentTarget.value })}>
              <option value="user">{copy.user}</option><option value="admin">{copy.admin}</option>
            </select>
          </label>
          <label className="grid gap-oai-2 text-sm text-oai-text-secondary">{copy.name}
            <input className={fieldStyle} name="name" defaultValue={user?.name} required maxLength={255} autocomplete="off" />
          </label>
          <label className="grid gap-oai-2 text-sm text-oai-text-secondary">{copy.email}
            <input className={fieldStyle} type="email" name="email" defaultValue={user?.email} required maxLength={255} autocomplete="off" />
          </label>
          <label className="grid gap-oai-2 text-sm text-oai-text-secondary">{user ? copy.newPassword : copy.password}
            <input className={fieldStyle} name="password" type="password" required={!user}
              minLength={8} maxLength={128} autocomplete="new-password" mix={ref(node => { input = node })} />
          </label>
          <div className="flex flex-wrap gap-oai-2">
            <Button variant="ghost" size="sm" onClick={() => { visible = !visible; input.type = visible ? 'text' : 'password'; handle.update() }}>
              {visible ? copy.hide : copy.show}
            </Button>
            {!user && <Button variant="ghost" size="sm" onClick={() => {
              const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
              input.value = Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => alphabet[byte % 64]).join('')
              visible = true
              input.type = 'text'
              handle.update()
              input.focus()
              input.select()
            }}>{copy.generate}</Button>}
          </div>
          {user && <label className="flex items-center gap-oai-4 text-sm">
            <input type="checkbox" role="switch" checked={active} disabled={own}
              mix={[ref(node => { toggle = node }), on('change', event => {
                if (!event.currentTarget.checked && user.active) {
                  event.currentTarget.checked = true
                  confirm = true
                } else active = event.currentTarget.checked
                handle.update()
              })]} />
            {copy.active}
          </label>}
        </fieldset>
        <div className="flex justify-end">
          <Button variant="primary" type="submit" loading={busy}>{copy.save}</Button>
        </div>
      </form>
    </Dialog>
  }
}
