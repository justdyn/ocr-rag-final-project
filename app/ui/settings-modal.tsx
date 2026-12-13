/**
 * Settings modal with Account, Password, and admin-only LLM / API panes.
 * Pane state and data loading stay here; pane controls stay in their extracts.
 */
import { on, type Handle } from 'remix/component'

import { routes } from '../routes.ts'
import { encryptLlmKey, type LlmKeyEnvelope, type LlmPublicKey } from './settings-llm-crypto.ts'
import { SHELL_COPY } from '../utils/chat-shell-copy.ts'
import { Dialog } from './primitives/dialog.tsx'
import { Tabs } from './primitives/tabs.tsx'
import { AccountPane } from './settings-account-pane.tsx'
import { PasswordPane } from './settings-password-pane.tsx'
import { LlmPane, type LlmConfigFormState } from './settings-llm-pane.tsx'
import { Icon, type IconName } from './icons.tsx'

export interface SettingsModalProps {
  userRole: 'admin' | 'user'
  userName: string
  userEmail: string
  opener?: HTMLElement | null
  onClose: () => void
}

type LlmConfigResponse = {
  text_correction_enabled?: boolean
  configured: boolean
  key_suffix: string | null
  base_url: string | null
  default_model: string | null
  source: 'db' | 'env'
  updated_at: number | null
}

type ActivePane = 'account' | 'password' | 'llm'

type NavItem = {
  id: ActivePane
  label: string
  icon: IconName
  keywords: string
  adminOnly?: boolean
}

const NAV_ITEMS: NavItem[] = [
  { id: 'account', label: 'Account', icon: 'User', keywords: 'profile email display name' },
  { id: 'password', label: 'Password', icon: 'Key', keywords: 'security change current new confirm' },
  {
    id: 'llm',
    label: 'LLM / API',
    icon: 'Settings',
    keywords: 'model key provider endpoint',
    adminOnly: true,
  },
]

const JSON_HEADERS = { 'Content-Type': 'application/json' }

export function SettingsModal(handle: Handle<SettingsModalProps>) {
  let isAdmin = handle.props.userRole === 'admin'
  let llmConfig: LlmConfigFormState = {
    api_key: '',
    base_url: '',
    model: '',
    key_suffix: null,
    source: 'none',
    configured: false,
    saving: false,
    error: null,
    success: null,
  }
  let accountForm = {
    name: handle.props.userName,
    saving: false,
    error: null as string | null,
    success: null as string | null,
  }
  let passwordForm = {
    current: '',
    next: '',
    saving: false,
    error: null as string | null,
    success: null as string | null,
  }

  function applyLlmResponse(data: LlmConfigResponse) {
    llmConfig.text_correction_enabled = data.text_correction_enabled ?? false
    llmConfig.configured = data.configured
    llmConfig.key_suffix = data.key_suffix
    llmConfig.base_url = data.base_url ?? ''
    llmConfig.model = data.default_model ?? ''
  }

  async function loadLlmConfig() {
    llmConfig.saving = true
    llmConfig.error = null
    handle.update()
    try {
      let response = await fetch(routes.settings.admin.llmConfig.get.href(), { method: 'GET', credentials: 'same-origin' })
      if (!response.ok) throw new Error('Failed to load')
      let data = (await response.json()) as LlmConfigResponse
      applyLlmResponse(data)
      llmConfig.source = data.configured ? data.source : 'none'
    } catch (e) {
      llmConfig.error = 'Could not load LLM config'
    } finally {
      llmConfig.saving = false
      handle.update()
    }
  }

  async function saveLlmConfig() {
    let apiKey = llmConfig.api_key
    llmConfig.api_key = ''
    let keyInput = document.getElementById('settings-llm-key') as HTMLInputElement | null
    if (keyInput) keyInput.value = ''
    llmConfig.saving = true
    llmConfig.error = null
    llmConfig.success = null
    handle.update()
    try {
      let payload: { api_key_envelope?: LlmKeyEnvelope; base_url?: string; model?: string; text_correction_enabled?: boolean } = {
        text_correction_enabled: llmConfig.text_correction_enabled,
      }
      if (apiKey) {
        let keyResponse = await fetch(routes.settings.admin.llmConfigPublicKey.get.href(), {
          method: 'GET', credentials: 'same-origin',
        })
        if (!keyResponse.ok) throw new Error('Could not prepare key encryption')
        let keyInfo = await keyResponse.json() as LlmPublicKey
        payload.api_key_envelope = await encryptLlmKey(apiKey, keyInfo.userId, keyInfo)
      }
      if (llmConfig.base_url !== '') payload.base_url = llmConfig.base_url
      if (llmConfig.model !== '') payload.model = llmConfig.model

      let response = await fetch(routes.settings.admin.llmConfig.put.href(), { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify(payload), credentials: 'same-origin' })
      if (!response.ok) {
        let err = await response.json().catch(() => ({}))
        throw new Error(err.detail ?? err.error ?? 'Save failed')
      }
      let data = (await response.json()) as LlmConfigResponse
      applyLlmResponse(data)
      llmConfig.source = 'db'
      llmConfig.success = 'Saved'
    } catch (e) {
      llmConfig.error = e instanceof Error ? e.message : 'Save failed'
    } finally {
      apiKey = ''
      llmConfig.saving = false
      handle.update()
    }
  }

  async function clearLlmKey() {
    llmConfig.saving = true
    llmConfig.error = null
    llmConfig.success = null
    handle.update()
    try {
      let response = await fetch(routes.settings.admin.llmConfig.put.href(), { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ api_key_envelope: null }), credentials: 'same-origin' })
      if (!response.ok) {
        let err = await response.json().catch(() => ({}))
        throw new Error(err.detail ?? err.error ?? 'Clear failed')
      }
      let data = (await response.json()) as LlmConfigResponse
      applyLlmResponse(data)
      llmConfig.source = data.configured ? data.source : 'none'
      llmConfig.api_key = ''
      llmConfig.success = 'API key cleared'
    } catch (e) {
      llmConfig.error = e instanceof Error ? e.message : 'Clear failed'
    } finally {
      llmConfig.saving = false
      handle.update()
    }
  }

  async function saveAccount() {
    accountForm.saving = true
    accountForm.error = null
    accountForm.success = null
    handle.update()
    try {
      let response = await fetch(routes.settings.account.post.href(), { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ name: accountForm.name }), credentials: 'same-origin' })
      if (!response.ok) {
        let err = await response.json().catch(() => ({}))
        throw new Error(err.detail ?? err.error ?? 'Save failed')
      }
      accountForm.success = 'Saved'
    } catch (e) {
      accountForm.error = e instanceof Error ? e.message : 'Save failed'
    } finally {
      accountForm.saving = false
      handle.update()
    }
  }

  async function savePassword() {
    passwordForm.saving = true
    passwordForm.error = null
    passwordForm.success = null
    if (passwordForm.next.length < 8) {
      passwordForm.saving = false
      passwordForm.error = 'New password must be at least 8 characters'
      handle.update()
      return
    }
    handle.update()
    try {
      let response = await fetch(routes.settings.password.post.href(), { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ current_password: passwordForm.current, new_password: passwordForm.next }), credentials: 'same-origin' })
      if (!response.ok) {
        let err = await response.json().catch(() => ({}))
        throw new Error(err.detail ?? err.error ?? 'Update failed')
      }
      passwordForm.current = ''
      passwordForm.next = ''
      passwordForm.success = 'Password updated'
    } catch (e) {
      passwordForm.error = e instanceof Error ? e.message : 'Update failed'
    } finally {
      passwordForm.saving = false
      handle.update()
    }
  }


  function close() {
    handle.props.onClose()
  }

  if (typeof window !== 'undefined' && isAdmin) handle.queueTask(loadLlmConfig)

  return () => {
    let content = {
      account: <AccountPane userEmail={handle.props.userEmail} name={accountForm.name}
        saving={accountForm.saving} error={accountForm.error} success={accountForm.success}
        onNameInput={event => { accountForm.name = (event.target as HTMLInputElement).value; handle.update() }}
        onSave={saveAccount} />,
      password: <PasswordPane current={passwordForm.current} next={passwordForm.next}
        saving={passwordForm.saving} error={passwordForm.error} success={passwordForm.success}
        onCurrentInput={event => { passwordForm.current = (event.target as HTMLInputElement).value; handle.update() }}
        onNextInput={event => { passwordForm.next = (event.target as HTMLInputElement).value; handle.update() }}
        onSave={savePassword} />,
      llm: isAdmin ? <LlmPane config={llmConfig}
        onApiKeyInput={event => { llmConfig.api_key = (event.target as HTMLInputElement).value; handle.update() }}
        onBaseUrlInput={event => { llmConfig.base_url = (event.target as HTMLInputElement).value; handle.update() }}
        onModelChange={model => { llmConfig.model = model; llmConfig.success = null; handle.update() }}
        onPrivacyChange={(key, enabled) => { llmConfig[key] = enabled; handle.update() }}
        onSave={saveLlmConfig} onClear={clearLlmKey} /> : null,
    }
    let tabs = NAV_ITEMS.filter(item => !item.adminOnly || isAdmin)
      .map(item => ({ ...item, icon: <Icon name={item.icon} size={20} />, content: content[item.id] }))
    return <Dialog id="settings-modal" title={SHELL_COPY.settings} layout="settings" opener={handle.props.opener}
      onClose={close}>
      {tabs.length ? <Tabs id="settings" label="Settings sections" tabs={tabs} sidebar />
        : <p role="status" className="text-oai-web-body-sm text-oai-text-secondary">No matching settings</p>}
    </Dialog>
  }
}
