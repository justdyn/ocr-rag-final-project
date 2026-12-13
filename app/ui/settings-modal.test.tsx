/**
 * Settings modal component test (node:test + remix/component/test + linkedom).
 * Verifies Account/Password panes replaced General stubs: default pane,
 * pane toggle, form fields, and admin-only LLM nav.
 */
import assert from 'node:assert/strict'
import { describe, it, before, after } from 'node:test'
import { parseHTML } from 'linkedom'

// --- DOM shim (must run before any remix/component import) -------------------------
let dom = parseHTML('<!doctype html><html><body></body></html>')
let globals = globalThis as Record<string, unknown>
for (let key of [
  'document',
  'window',
  'HTMLElement',
  'Element',
  'Node',
  'NodeList',
  'Text',
  'Comment',
  'DocumentFragment',
  'CharacterData',
  'CSSStyleDeclaration',
  'MutationObserver',
  'customElements',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
]) {
  let value = (dom as unknown as Record<string, unknown>)[key]
  if (value !== undefined) globals[key] = value
}

// prefersReducedMotion guards every animate() call — reduced = instant, node-safe.
;(globals.window as unknown as { matchMedia: () => { matches: boolean } }).matchMedia = () => ({
  matches: true,
})

Object.defineProperties(dom.HTMLElement.prototype, {
  open: { configurable: true, get(this: HTMLElement) { return this.hasAttribute('open') } },
  showModal: { configurable: true, value(this: HTMLElement) { this.setAttribute('open', '') } },
  close: { configurable: true, value(this: HTMLElement) {
    this.removeAttribute('open')
    this.dispatchEvent(new dom.Event('close'))
  } },
})

class FakeCSSStyleSheet {
  cssRules: { cssText: string }[] = []
  insertRule(rule: string, index = 0): number {
    this.cssRules.splice(index, 0, { cssText: rule })
    return index
  }
  deleteRule(index: number): void {
    this.cssRules.splice(index, 1)
  }
}
globals.CSSStyleSheet = FakeCSSStyleSheet
;(dom.document as unknown as { adoptedStyleSheets: unknown[] }).adoptedStyleSheets = []

let originalFetch = globalThis.fetch
let mockFetch: typeof fetch = async () => new Response('', { status: 200 })
before(() => {
  globalThis.fetch = (...args) => mockFetch(...args)
})
after(() => {
  globalThis.fetch = originalFetch
})

// --- dynamic imports after the shim -----------------------------------------
let { render } = await import('remix/component/test')
let { SearchField } = await import('./primitives/search-field.tsx')
let { SettingsModal } = await import('./settings-modal.tsx')

function makeProps(overrides: Partial<{ userRole: 'admin' | 'user'; opener: HTMLElement | null }> = {}) {
  return {
    userRole: 'user' as const,
    userName: 'Test User',
    userEmail: 'test@example.com',
    onClose: () => {},
    ...overrides,
  }
}

describe('settings-modal component', () => {
  it('defaults to Account pane with read-only email and name input', () => {
    let view = render(<SettingsModal {...makeProps()} />)
    let root = view.$('dialog')!
    assert.ok(root)

    assert.match(root.textContent ?? '', /Account/)
    assert.match(root.textContent ?? '', /Email cannot be changed/)
    assert.match(root.textContent ?? '', /Display name/)
    assert.doesNotMatch(root.textContent ?? '', /Coming soon/)

    let emailInput = root.querySelector('input[type="email"]') as HTMLInputElement
    assert.ok(emailInput)
    assert.equal(emailInput.getAttribute('value'), 'test@example.com')
    assert.ok(emailInput.hasAttribute('disabled'), 'email must be read-only')

    let nameInput = root.querySelector('#settings-name') as HTMLInputElement
    assert.ok(nameInput)
    assert.equal(nameInput.getAttribute('value'), 'Test User')

    let saveBtn = [...root.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').includes('Save'),
    )
    assert.ok(saveBtn, 'Save button present')

    view.cleanup()
  })

  it('Password pane has current + new password inputs with min length', async () => {
    let view = render(<SettingsModal {...makeProps()} />)
    let root = view.$('dialog')!

    let pwdTab = [...root.querySelectorAll('button[role="tab"]')].find((b) =>
      (b.textContent ?? '').includes('Password'),
    )
    assert.ok(pwdTab, 'Password nav item present')
    ;(pwdTab as HTMLElement).click()
    // Wait for async update tick (pane swap re-renders on queued update)
    await new Promise((r) => setTimeout(r, 50))

    let root2 = view.$('dialog')!
    let pwdInputs = [...root2.querySelectorAll('input[type="password"]')]
    assert.equal(pwdInputs.length, 2)
    assert.equal(pwdInputs[1].getAttribute('minlength'), '8')
    assert.match(root2.textContent ?? '', /Minimum 8 characters/)

    let updateBtn = [...root2.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').includes('Update'),
    )
    assert.ok(updateBtn, 'Update button present')

    view.cleanup()
  })

  it('non-admin has no LLM / API tab', () => {
    let view = render(<SettingsModal {...makeProps({ userRole: 'user' })} />)
    let root = view.$('dialog')!
    let tabs = [...root.querySelectorAll('button[role="tab"]')].map((b) => b.textContent ?? '')
    assert.ok(tabs.some((t) => t.includes('Account')))
    assert.ok(tabs.some((t) => t.includes('Password')))
    assert.ok(!tabs.some((t) => t.includes('LLM / API')))
    assert.equal(root.querySelector('#settings-llm-model-label'), null)
    view.cleanup()
  })

  it('admin has LLM / API tab', () => {
    let view = render(<SettingsModal {...makeProps({ userRole: 'admin' })} />)
    let root = view.$('dialog')!
    let tabs = [...root.querySelectorAll('button[role="tab"]')].map((b) => b.textContent ?? '')
    assert.ok(tabs.some((t) => t.includes('LLM / API')))
    view.cleanup()
  })

  it('encrypts the entered key and clears the input on success and failure', async () => {
    let pair = await crypto.subtle.generateKey(
      { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
      true,
      ['encrypt', 'decrypt'],
    )
    let spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey))
    let keyInfo = {
      kid: 'rsa-test-v1', userId: 'admin-1',
      publicKey: btoa(String.fromCharCode(...spki)),
    }
    let saved: Record<string, unknown> | undefined
    let failPublicKey = false
    let plaintext = 'sk-ui-test-secret-1234'
    mockFetch = async (input, init) => {
      let url = String(input)
      if (url.includes('/models')) return Response.json({ items: [] })
      if (url.includes('/public-key')) {
        return failPublicKey ? Response.json({}, { status: 503 }) : Response.json(keyInfo)
      }
      if (init?.method === 'PUT') {
        saved = JSON.parse(String(init.body)) as Record<string, unknown>
        return Response.json({ configured: true, source: 'db', key_suffix: '1234' })
      }
      return Response.json({ configured: false, source: 'none' })
    }

    async function enterAndSubmit() {
      let view = render(<SettingsModal {...makeProps({ userRole: 'admin' })} />)
      let tab = [...view.$('dialog')!.querySelectorAll('button[role="tab"]')]
        .find(item => item.textContent?.trim() === 'LLM / API')
      assert.ok(tab)
      ;(tab as HTMLButtonElement).click()
      await new Promise(resolve => setImmediate(resolve))
      let input = view.$('#settings-llm-key') as HTMLInputElement
      assert.ok(input)
      input.value = plaintext
      input.dispatchEvent(new dom.Event('input', { bubbles: true }))
      let save = [...view.$('dialog')!.querySelectorAll('button')]
        .filter(item => item.textContent?.trim() === 'Save').at(-1)
      assert.ok(save)
      ;(save as HTMLButtonElement).click()
      assert.equal(input.value, '')
      await new Promise(resolve => setTimeout(resolve, 100))
      view.cleanup()
    }

    try {
      await enterAndSubmit()
      assert.ok(saved)
      assert.doesNotMatch(JSON.stringify(saved), /sk-ui-test-secret-1234/)
      assert.ok((saved.api_key_envelope as { ciphertext?: string }).ciphertext)

      saved = undefined
      failPublicKey = true
      await enterAndSubmit()
      assert.equal(saved, undefined)
    } finally {
      mockFetch = async () => new Response('', { status: 200 })
    }
  })

  it('saves the selected default model only after Save', async () => {
    let saved: unknown
    mockFetch = async (input, init) => {
      if (String(input).startsWith('/models')) {
        return Response.json({ items: [{ id: 'provider/next', name: 'Next model' }] })
      }
      if (init?.method === 'PUT') saved = JSON.parse(String(init.body))
      return Response.json({ configured: true, source: 'db', default_model: 'provider/current' })
    }
    let view = render(<SettingsModal {...makeProps({ userRole: 'admin' })} />)
    function button(text: string) {
      let found = [...view.$('dialog')!.querySelectorAll('button')].find((item) => item.textContent?.trim() === text && !item.closest('[hidden]'))
      assert.ok(found, `Missing button: ${text}`)
      return found
    }
    try {
      button('LLM / API').click()
      await new Promise((resolve) => setImmediate(resolve))
      let picker = view.$('button[aria-labelledby^="settings-llm-model-label"]')
      let switches = [...view.$('dialog')!.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
      assert.deepEqual(switches.map((input) => input.name), ['text_correction_enabled'])
      assert.ok(picker)
      picker.click()
      await new Promise((resolve) => setImmediate(resolve))
      view.$('button[data-model-id="provider/next"]')!.click()
      await new Promise((resolve) => setImmediate(resolve))
      assert.equal(saved, undefined)
      button('Save').click()
      await new Promise((resolve) => setImmediate(resolve))
      assert.equal((saved as { model?: string } | undefined)?.model, 'provider/next')
    } finally {
      view.cleanup()
      mockFetch = async () => new Response('', { status: 200 })
    }
  })

  it('allows manual model entry when the catalog fails', async () => {
    mockFetch = async (input) => String(input).startsWith('/models')
      ? Response.json({ error: 'Unavailable' }, { status: 503 })
      : Response.json({ configured: true, source: 'db', default_model: 'provider/current' })
    let view = render(<SettingsModal {...makeProps({ userRole: 'admin' })} />)
    try {
      let tab = [...view.$('dialog')!.querySelectorAll('button[role="tab"]')]
        .find((item) => item.textContent?.trim() === 'LLM / API')
      assert.ok(tab)
      ;(tab as HTMLButtonElement).click()
      await new Promise((resolve) => setImmediate(resolve))
      assert.equal(view.$('#settings-llm-model')?.getAttribute('value'), 'provider/current')
      assert.match(view.$('dialog')?.textContent ?? '', /Enter a model ID/)
    } finally {
      view.cleanup()
      mockFetch = async () => new Response('', { status: 200 })
    }
  })

  it('exposes labelled account fields and settings navigation with search', () => {
    let view = render(<SettingsModal {...makeProps()} />)
    let dialog = view.$('dialog')!
    assert.equal(dialog.getAttribute('aria-labelledby'), 'settings-modal-title')
    assert.ok(dialog.querySelector('label[for="settings-name"]'))
    assert.ok(dialog.querySelector('input[type="search"][aria-label="Search settings"]'))
    assert.ok(dialog.querySelector('[role="tablist"][aria-label="Settings sections"]'))
    assert.equal(dialog.getAttribute('data-layout'), 'settings')
    assert.match(dialog.className, /bottom-0/)
    assert.ok(dialog.className.includes('h-[min(572.5px,85dvh)]'))
    assert.ok(!dialog.className.includes('md:h-fit'))
    assert.match(dialog.querySelector('[role="tablist"]')?.className ?? '', /md:flex-col/)
    let accountTab = dialog.querySelector('#settings-tab-account')!
    assert.ok(accountTab.querySelector('svg[width="20"]'), 'Account tab has a 20px leading icon')
    assert.match(dialog.querySelector('#settings-panel-account h3')?.className ?? '', /border-b.*py-oai-6/)
    assert.match(dialog.querySelector('#settings-email')?.parentElement?.parentElement?.className ?? '', /min-h-\[60px\].*border-b.*border-oai-border-light/)
    view.cleanup()
  })

  it('SearchField forwards its name and class, disables input, and clears with its button', async () => {
    let clears = 0
    let view = render(<div>
      <SearchField id="disabled-search" name="query" label="Find records" className="field-slot"
        value="" disabled onInput={() => {}} onClear={() => {}} />
      <SearchField label="Find settings" value="password" onInput={() => {}} onClear={() => { clears++ }} />
    </div>)
    try {
      let input = view.$('#disabled-search')!
      assert.equal(input.getAttribute('aria-label'), 'Find records')
      assert.equal(input.getAttribute('name'), 'query')
      assert.ok(input.hasAttribute('disabled'))
      assert.ok(input.parentElement?.classList.contains('field-slot'))
      assert.equal(view.container.querySelectorAll('button[aria-label="Clear search"]').length, 1)
      await view.act(() => (view.$('button[aria-label="Clear search"]') as HTMLElement).click())
      assert.equal(clears, 1)
    } finally {
      view.cleanup()
    }
  })

  it('filters Settings by label and keyword, keeps admin gated, and activates on Enter', async () => {
    let view = render(<SettingsModal {...makeProps()} />)
    try {
      let input = view.$('input[type="search"]') as HTMLInputElement
      let tabs = () => Array.from(view.$('dialog')!.querySelectorAll('[role="tab"]'), tab => tab.textContent)
      async function search(value: string) {
        await view.act(() => {
          input.value = value
          input.dispatchEvent(new dom.Event('input', { bubbles: true }))
        })
      }
      await search(' PASS ')
      assert.deepEqual(tabs(), ['Password'])
      await view.act(() => input.dispatchEvent(Object.assign(new dom.Event('keydown', { bubbles: true, cancelable: true }), { key: 'Enter' })))
      assert.equal(view.$('#settings-tab-password')?.getAttribute('aria-selected'), 'true')
      await search('email')
      assert.deepEqual(tabs(), ['Account'])
      await search('provider')
      assert.deepEqual(tabs(), [])
      assert.match(view.$('dialog')!.textContent!, /No settings found/)
      await view.act(() => input.dispatchEvent(Object.assign(new dom.Event('keydown', { bubbles: true, cancelable: true }), { key: 'Escape' })))
      assert.deepEqual(tabs(), ['Account', 'Password'])
      assert.equal(input.value, '')
    } finally {
      view.cleanup()
    }
  })

  it('has no ChatGPT stub categories', () => {
    let view = render(<SettingsModal {...makeProps({ userRole: 'admin' })} />)
    let root = view.$('dialog')!
    let text = root.textContent ?? ''
    assert.doesNotMatch(text, /Billing/)
    assert.doesNotMatch(text, /\bGeneral\b/)
    assert.doesNotMatch(text, /Data controls/)
    view.cleanup()
  })

  it('keeps the existing Password pane reachable through tabs', async () => {
    let view = render(<SettingsModal {...makeProps()} />)
    let tab = [...view.$('dialog')!.querySelectorAll('button[role="tab"]')]
      .find((button) => button.textContent?.trim() === 'Password')
    assert.ok(tab)
    ;(tab as HTMLElement).click()
    await new Promise((resolve) => setTimeout(resolve, 20))
    assert.equal(view.$('#settings-tab-password')?.getAttribute('aria-selected'), 'true')
    assert.equal(view.$('#settings-current-password')?.getAttribute('type'), 'password')
    view.cleanup()
  })

  it('returns focus to the supplied trigger when Escape closes the settings dialog', async () => {
    let trigger = dom.document.createElement('button') as HTMLButtonElement
    let focusReturned = false
    trigger.focus = () => { focusReturned = true }
    dom.document.body.append(trigger)
    let view = render(<SettingsModal {...makeProps({ opener: trigger })} />)
    try {
      await new Promise((resolve) => setTimeout(resolve, 20))
      view.$('dialog')!.dispatchEvent(new dom.Event('cancel', { cancelable: true }))
      assert.equal(view.$('dialog')?.hasAttribute('open'), false)
      assert.equal(focusReturned, true)
    } finally {
      view.cleanup()
      trigger.remove()
    }
  })
})
