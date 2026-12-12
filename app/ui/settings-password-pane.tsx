/**
 * Settings → Password pane (§3.5). Presentational: state + save live in settings-modal host.
 * Saves via routes.settings.password; new password min length 8 enforced client + server.
 */
import type { Handle } from 'remix/component'

import { SettingsField } from './settings-field.tsx'
import { Alert } from './primitives/alert.tsx'
import { Button } from './primitives/button.tsx'

export interface PasswordPaneProps {
  current: string
  next: string
  saving: boolean
  error: string | null
  success: string | null
  onCurrentInput: (event: Event) => void
  onNextInput: (event: Event) => void
  onSave: () => void
}

export function PasswordPane(handle: Handle<PasswordPaneProps>) {
  return () => {
    let { current, next, saving, error, success, onCurrentInput, onNextInput, onSave } =
      handle.props
    return (
      <div>
        <h3 className="border-b border-oai-border-light py-oai-6 text-lg leading-7 font-medium">Password</h3>
        <div className="grid gap-0">
          <SettingsField
            id="settings-current-password"
            name="current_password"
            label="Current password"
            type="password"
            autocomplete="current-password"
            value={current}
            placeholder="Enter current password"
            disabled={saving}
            onInput={onCurrentInput}
          />
          <SettingsField
            id="settings-new-password"
            name="new_password"
            label="New password"
            type="password"
            autocomplete="new-password"
            value={next}
            placeholder="Enter new password (min 8 characters)"
            minLength={8}
            disabled={saving}
            onInput={onNextInput}
            hint="Minimum 8 characters"
          />
          {error && <Alert tone="error" title={error} />}
          {success && <Alert tone="success" title={success} />}
          <div className="flex flex-wrap gap-oai-4">
            <Button variant="primary" onClick={onSave} loading={saving}
            >
              {saving ? 'Updating...' : 'Update'}
            </Button>
          </div>
        </div>
      </div>
    )
  }
}
