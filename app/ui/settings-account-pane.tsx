/**
 * Settings → Account pane (§3.5). Presentational: state + save live in settings-modal host.
 * Email is read-only; display name saves via routes.settings.account.
 */
import type { Handle } from 'remix/component'

import { SettingsField } from './settings-field.tsx'
import { Alert } from './primitives/alert.tsx'
import { Button } from './primitives/button.tsx'

export interface AccountPaneProps {
  userEmail: string
  name: string
  saving: boolean
  error: string | null
  success: string | null
  onNameInput: (event: Event) => void
  onSave: () => void
}

export function AccountPane(handle: Handle<AccountPaneProps>) {
  return () => {
    let { userEmail, name, saving, error, success, onNameInput, onSave } = handle.props
    return (
      <div>
        <h3 className="border-b border-oai-border-light py-oai-6 text-lg leading-7 font-medium">Account</h3>
        <div className="grid gap-0">
          <SettingsField
            id="settings-email"
            name="email"
            label="Email"
            type="email"
            value={userEmail}
            disabled
            required={false}
            hint="Email cannot be changed"
          />
          <SettingsField
            id="settings-name"
            name="name"
            label="Display name"
            value={name}
            placeholder="Your name"
            disabled={saving}
            onInput={onNameInput}
          />
          {error && <Alert tone="error" title={error} />}
          {success && <Alert tone="success" title={success} />}
          <div className="flex flex-wrap gap-oai-4">
            <Button variant="primary" onClick={onSave} loading={saving}
            >
              {saving ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </div>
      </div>
    )
  }
}
