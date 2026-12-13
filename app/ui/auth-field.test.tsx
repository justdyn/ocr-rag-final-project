import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseHTML } from 'linkedom'

const dom = parseHTML('<!doctype html><html><body></body></html>')
for (const key of ['window', 'document', 'HTMLElement', 'Element', 'Node', 'Text', 'Comment', 'DocumentFragment', 'MutationObserver']) {
  const value = (dom as unknown as Record<string, unknown>)[key]
  if (value !== undefined) (globalThis as Record<string, unknown>)[key] = value
}

Object.assign(globalThis, { CSSStyleSheet: class { cssRules: string[] = []; insertRule(rule: string, i = 0) { this.cssRules.splice(i, 0, rule) } deleteRule(i: number) { this.cssRules.splice(i, 1) } } })
Object.assign(dom.document, { adoptedStyleSheets: [] })

const { render } = await import('remix/component/test')
const { AuthPasswordField } = await import('./auth-field.tsx')

test('password reveal keeps the same input and its typed value', async () => {
  const view = render(<AuthPasswordField id="password" name="password" label="Password" autocomplete="current-password" />)
  try {
    const input = view.container.querySelector('input')!
    const toggle = view.container.querySelector('button')!
    input.value = 'example-password'
    for (const reveal of [true, false]) {
      toggle.dispatchEvent(new dom.Event('click', { bubbles: true }))
      await new Promise<void>(resolve => queueMicrotask(resolve))
      assert.equal(view.container.querySelector('input'), input)
      assert.equal(input.value, 'example-password')
      assert.equal(input.type, reveal ? 'text' : 'password')
      assert.equal(toggle.getAttribute('aria-label'), reveal ? 'Hide password' : 'Show password')
      assert.equal(toggle.getAttribute('aria-pressed'), String(reveal))
    }
  } finally {
    view.cleanup()
  }
})
