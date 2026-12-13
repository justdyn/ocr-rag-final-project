/**
 * Settings → LLM / API pane (§3.5, admin-only). Presentational: state + fetches live in
 * settings-modal host. Loads/saves via routes.settings.admin.llmConfig.
 */
import { on, type Handle } from 'remix/component'

import { ChatModelSelector } from './chat-shell/model-selector.tsx'
import { SettingsField } from './settings-field.tsx'
import { Alert } from './primitives/alert.tsx'
import { Button } from './primitives/button.tsx'

export type LlmConfigFormState = {
  text_correction_enabled?: boolean
  api_key: string
  base_url: string
  model: string
  key_suffix: string | null
  source: 'db' | 'env' | 'none'
  configured: boolean
  saving: boolean
  error: string | null
  success: string | null
}

export interface LlmPaneProps {
  config: LlmConfigFormState
  onApiKeyInput: (event: Event) => void
  onBaseUrlInput: (event: Event) => void
  onModelChange: (model: string) => void
  onPrivacyChange: (key: 'text_correction_enabled', enabled: boolean) => void
  onSave: () => void
  onClear: () => void
}

export function LlmPane(handle: Handle<LlmPaneProps>) {
  let catalogFailed = false
  return () => {
    let { config, onApiKeyInput, onBaseUrlInput, onModelChange, onPrivacyChange, onSave, onClear } = handle.props
    return (
      <div>
        <h3 className="border-b border-oai-border-light py-oai-6 text-lg leading-7 font-medium">LLM / API</h3>
        <div className="grid gap-0">
          {config.saving ? (
            <div className="grid min-h-[60px] items-center gap-oai-2 border-b border-oai-border-light py-oai-4 sm:grid-cols-[minmax(8rem,1fr)_minmax(0,2fr)]">
              <span className="text-oai-web-body-sm text-oai-text-secondary">Loading...</span>
            </div>
          ) : (
            <>
              <SettingsField
                id="settings-llm-key"
                name="api_key"
                label="API Key"
                type="password"
                autocomplete="off"
                value={config.api_key}
                placeholder={config.key_suffix ? `••••${config.key_suffix}` : 'Enter API key to override'}
                disabled={config.saving}
                onInput={onApiKeyInput}
                hint={config.key_suffix ? "Saved as ••••" + config.key_suffix + " (" + config.source + "). Leave blank to keep current." : "Leave blank to keep current."}
              />
              <SettingsField
                id="settings-llm-base-url"
                name="base_url"
                label="Base URL"
                type="text"
                value={config.base_url}
                placeholder="https://api.openai.com/v1"
                disabled={config.saving}
                onInput={onBaseUrlInput}
                hint="Override default API base URL. Leave blank to keep current."
              />
              {catalogFailed ? (
                <SettingsField
                  id="settings-llm-model"
                  name="model"
                  label="Default Model"
                  value={config.model}
                  placeholder="gpt-4o-mini"
                  onInput={(event) => onModelChange((event.target as HTMLInputElement).value)}
                  hint="Could not load models. Enter a model ID."
                />
              ) : (
                <div className="grid min-h-[60px] items-center gap-oai-2 border-b border-oai-border-light py-oai-4 sm:grid-cols-[minmax(8rem,1fr)_minmax(0,2fr)]">
                  <span id="settings-llm-model-label">Default Model</span>
                  <ChatModelSelector
                    labelledBy="settings-llm-model-label"
                    selectedModelId={config.model || null}
                    selectedModelLabel={config.model}
                    onSelect={(model) => onModelChange(model.id)}
                    onLoadError={() => {
                      catalogFailed = true
                      handle.update()
                    }}
                  />
                </div>
              )}
              <div className="grid gap-oai-2 py-oai-4">
                <label className="flex items-center gap-oai-2">
                  <input type="checkbox" name="text_correction_enabled" checked={config.text_correction_enabled ?? false}
                    aria-describedby="settings-ocr-privacy-hint"
                    mix={on('change', event => onPrivacyChange('text_correction_enabled', event.currentTarget.checked))} />
                  Correct low-confidence OCR text
                </label>
                <p id="settings-ocr-privacy-hint" className="text-oai-web-body-sm text-oai-text-secondary">
                  Sends only masked OCR text to the LLM. Pattern matching may miss names and other identifiers.
                </p>
              </div>
              {config.error && <Alert tone="error" title={config.error} />}
              {config.success && <Alert tone="success" title={config.success} />}
              <div className="flex flex-wrap gap-oai-4">
                <Button variant="primary" onClick={onSave} loading={config.saving}
                >
                  {config.saving ? 'Saving...' : 'Save'}
                </Button>
                {config.configured && (
                  <Button variant="outline" onClick={onClear} disabled={config.saving}
                  >
                    Clear API Key
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    )
  }
}
