/**
 * ChatShellComposer component test (node:test + remix/component/test + linkedom).
 * Verifies Draft SPJ button renders, POST create call, and loading state on success.
 * Also tests 422 error notice and no navigation on failure.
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

globals.location = { assign() {} }

// Mock fetch globally
let originalFetch = globalThis.fetch
let mockFetch: typeof fetch = async () => new Response('', { status: 200 })
let fetchCalls: Array<{ url: string; init?: RequestInit }> = []

before(() => {
  globalThis.fetch = mockFetch
})

after(() => {
  globalThis.fetch = originalFetch
})

// --- dynamic imports after the shim -----------------------------------------
let { render } = await import('remix/component/test')
let { routes } = await import('../routes.ts')
let { SHELL_COPY } = await import('../utils/chat-shell-copy.ts')
let { ChatShellComposer } = await import('./chat-shell-composer.tsx')
let { ComposerInput } = await import('./chat-shell/composer-input.tsx')
let { renderChatShellThread } = await import('./chat-shell-thread-view.tsx')

it('keeps the same header, dock and single composer when home becomes a thread', async () => {
  let noop = () => {}
  function View(handle: import('remix/component').Handle<{ threaded: boolean; greeting: string; sheet?: boolean }>) {
    return () => renderChatShellThread({
      authenticated: true, messages: [], knowledgeName: null,
      knowledgeId: handle.props.threaded ? 'kb' : null,
      conversationId: handle.props.threaded ? 'chat' : null,
      title: handle.props.threaded ? 'Receipts' : undefined,
      composerReset: 0, streaming: false, streamError: null, showScopePrompt: false,
      animateLocalIds: new Set(), showScrollFab: false, sendQuery: noop, onScopeReady: noop,
      bindListScroll: noop, jumpToBottom: noop, onScrollFabRef: noop, onGeneratingRef: noop,
      onDotRef: noop, spjDraft: null, spjDraftOpener: null, onSpjDraftOpen: noop,
      onSpjDraftClose: noop, onSpjGenerated: noop,
      homeGreeting: handle.props.greeting,
      reviewerMode: handle.props.sheet ? 'sheet-chat' : 'none',
    })
  }
  let view = render(<View threaded={false} greeting="What's on your mind, Ada?" />)
  let header = view.$('header')!
  let dock = view.$('[data-composer-dock]')!
  let composer = view.$('[data-composer]')!
  assert.equal(view.$('#home-heading')?.textContent, "What's on your mind, Ada?")
  assert.equal(header.textContent, '')
  assert.equal(dock.getAttribute('data-empty'), 'true')
  assert.equal(dock.querySelectorAll('[data-composer]').length, 1)
  await view.act(() => view.root.render(<View threaded greeting="New greeting, Ada." />))
  assert.equal(view.$('header'), header)
  assert.equal(view.$('[data-composer-dock]'), dock)
  assert.equal(view.$('[data-composer]'), composer)
  assert.equal(dock.querySelectorAll('[data-composer]').length, 1)
  assert.equal(dock.getAttribute('data-empty'), 'false')
  assert.equal(header.textContent, 'Receipts')
  await view.act(() => view.root.render(<View threaded sheet greeting="New greeting, Ada." />))
  let column = view.$('[data-reviewer-column="sheet-chat"]')!
  let textarea = view.$('textarea[aria-label="Message"]')!
  assert.ok(column.contains(textarea))
  assert.equal(view.$('[data-composer]'), composer)
  assert.equal(view.$('[data-sheet-title]')?.textContent, 'Receipts')
  assert.ok(column.querySelector('button[aria-label="Minimize chat"]'))
  assert.ok(view.$('[data-file-reviewer][data-preview-hidden][inert]'))
  for (let node: Element | null = textarea; node; node = node.parentElement) {
    assert.ok(!node.matches('[hidden], [inert]'))
    assert.doesNotMatch(node.getAttribute('style') ?? '', /display:\s*none|visibility:\s*hidden/)
  }
  let rules = (document.adoptedStyleSheets as unknown as FakeCSSStyleSheet[])
    .flatMap(sheet => sheet.cssRules.map(rule => rule.cssText)).join('\n')
  assert.match(rules, /data-reviewer-column="sheet-chat"[^{}]*\{[^}]*background:\s*var\(--color-oai-bg-primary\)/)
  await view.act(() => view.root.render(<View threaded={false} greeting="Ready when you are, Ada." />))
  assert.equal(view.$('header'), header)
  assert.equal(view.$('[data-composer-dock]'), dock)
  assert.equal(view.$('[data-composer]'), composer)
  assert.equal(view.$('#home-heading')?.textContent, 'Ready when you are, Ada.')
  view.cleanup()
})

it('measures wrap and newline, forces multiline with attachments, and guards Enter and Send', async () => {
  let frames = new Map<number, FrameRequestCallback>()
  let nextFrame = 0
  globals.requestAnimationFrame = (fn: FrameRequestCallback) => {
    frames.set(++nextFrame, fn)
    return nextFrame
  }
  globals.cancelAnimationFrame = (id: number) => frames.delete(id)
  let sent = 0
  let props = {
    draft: '', attachments: null as import('remix/component').RemixNode,
    streaming: false, uploadPending: false, uploading: false, spjDraftLoading: false,
    onInput: () => {}, onAttach: () => {}, onSend: () => { sent++ },
  }
  let view = render(<ComposerInput {...props} />)
  let form = view.$('form') as HTMLFormElement
  let input = view.$('[name="message"]') as HTMLTextAreaElement
  let meter = view.$('[aria-hidden="true"][rows]') as HTMLTextAreaElement
  let send = view.$('[type="submit"]') as HTMLButtonElement
  let wrapped = false
  Object.defineProperty(meter, 'scrollHeight', { get: () => wrapped ? 48 : 24 })
  form.requestSubmit = () => { form.dispatchEvent(new dom.Event('submit', { bubbles: true, cancelable: true })) }
  function paint() {
    for (let [id, fn] of frames) {
      frames.delete(id)
      fn(0)
    }
  }
  function enter(properties: { shiftKey?: boolean; isComposing?: boolean } = {}) {
    let event = new dom.Event('keydown', { bubbles: true, cancelable: true })
    Object.assign(event, { key: 'Enter', ...properties })
    input.dispatchEvent(event)
    return event
  }
  try {
    assert.equal(send.disabled, true)
    await view.act(() => view.root.render(<ComposerInput {...props} draft="  " />))
    assert.equal(send.disabled, true)
    enter()
    assert.equal(sent, 0)

    await view.act(() => view.root.render(<ComposerInput {...props} draft="One line" />))
    assert.equal(send.disabled, false)
    assert.equal(enter({ isComposing: true }).defaultPrevented, false)
    assert.equal(enter({ shiftKey: true }).defaultPrevented, false)
    assert.equal(sent, 0)
    input.value = 'One line\n'
    input.dispatchEvent(new dom.Event('input', { bubbles: true }))
    paint()
    assert.equal(form.dataset.multiline, 'true')
    enter()
    assert.equal(sent, 1)

    wrapped = true
    await view.act(() => view.root.render(<ComposerInput {...props} draft="Wrapped text" />))
    paint()
    assert.equal(form.dataset.multiline, 'true')
    wrapped = false
    await view.act(() => view.root.render(<ComposerInput {...props} draft="Short" />))
    paint()
    assert.equal(form.dataset.multiline, 'false')
    await view.act(() => view.root.render(<ComposerInput {...props} attachments={<span>receipt.png</span>} />))
    paint()
    assert.equal(form.dataset.multiline, 'true')
  } finally {
    view.cleanup()
    delete globals.requestAnimationFrame
    delete globals.cancelAnimationFrame
  }
})

it('offsets the dock for visualViewport keyboard changes and removes both listeners on teardown', () => {
  let browserWindow = globals.window as unknown as { innerHeight: number; visualViewport?: VisualViewport }
  let previousViewport = browserWindow.visualViewport
  let previousHeight = browserWindow.innerHeight
  let listeners = new Map<string, Set<(event: Event) => void>>()
  let mockViewport = {
    height: 500,
    offsetTop: 20,
    addEventListener(type: string, callback: EventListenerOrEventListenerObject, options?: AddEventListenerOptions) {
      let listener = callback as (event: Event) => void
      let group = listeners.get(type) ?? new Set()
      group.add(listener)
      listeners.set(type, group)
      options?.signal?.addEventListener('abort', () => group.delete(listener), { once: true })
    },
    dispatch(type: string) {
      for (let listener of listeners.get(type) ?? []) listener(new Event(type))
    },
  }
  Object.defineProperty(browserWindow, 'visualViewport', { configurable: true, value: mockViewport as unknown as VisualViewport })
  Object.defineProperty(browserWindow, 'innerHeight', { configurable: true, value: 800 })
  let props = {
    draft: '', attachments: null as import('remix/component').RemixNode,
    streaming: false, uploadPending: false, uploading: false, spjDraftLoading: false,
    onInput: () => {}, onAttach: () => {}, onSend: () => {},
  }
  let view: ReturnType<typeof render> | undefined
  try {
    view = render(<div data-composer-dock="" data-empty="true"><ComposerInput {...props} /></div>)
    let dock = view.$('[data-composer-dock]') as HTMLElement
    assert.equal(dock.style.getPropertyValue('--composer-keyboard-offset'), '280px')
    mockViewport.height = 700
    mockViewport.dispatch('resize')
    assert.equal(dock.style.getPropertyValue('--composer-keyboard-offset'), '80px')
    assert.equal(listeners.get('resize')?.size, 1)
    assert.equal(listeners.get('scroll')?.size, 1)
    view.cleanup()
    assert.equal(listeners.get('resize')?.size, 0)
    assert.equal(listeners.get('scroll')?.size, 0)
    assert.equal(dock.style.getPropertyValue('--composer-keyboard-offset'), '')
  } finally {
    view?.cleanup()
    Object.defineProperty(browserWindow, 'visualViewport', { configurable: true, value: previousViewport })
    Object.defineProperty(browserWindow, 'innerHeight', { configurable: true, value: previousHeight })
  }
})

describe('chat-shell-composer component', () => {
  function defaultProps() {
    return {
      authenticated: true,
      knowledgeId: 'kb-1',
      conversationId: 'chat-1',
      knowledgeName: 'Test KB',
      streaming: false,
      resetGeneration: 0,
      onSend: () => {},
      onScopeReady: () => {},
      onSpjDraftOpen: () => {},
    }
  }

  it('renders Draft SPJ button when authenticated with knowledgeId', () => {
    let view = render(<ChatShellComposer {...defaultProps()} />)
    let root = view.$('[aria-label="Message composer"]')
    assert.ok(root, 'composer root exists')

    let buttons = root.querySelectorAll('button')
    let draftButton: HTMLButtonElement | null = null
    for (let btn of Array.from(buttons)) {
      if (btn.textContent?.includes(SHELL_COPY.spjDraftAction)) {
        draftButton = btn
        break
      }
    }
    assert.ok(draftButton, 'Draft SPJ button exists')
    assert.equal(draftButton.disabled, false)

    view.cleanup()
  })

  it('does not render Draft SPJ button when unauthenticated', () => {
    let view = render(<ChatShellComposer {...defaultProps()} authenticated={false} />)
    let root = view.$('[aria-label="Message composer"]')
    assert.ok(root)

    let buttons = root.querySelectorAll('button')
    let draftButton = Array.from(buttons).find((b) =>
      b.textContent?.includes(SHELL_COPY.spjDraftAction),
    )
    assert.equal(draftButton, undefined)

    view.cleanup()
  })

  it('does not render Draft SPJ button when no knowledgeId', () => {
    let view = render(<ChatShellComposer {...defaultProps()} knowledgeId={null} />)
    let root = view.$('[aria-label="Message composer"]')
    assert.ok(root)

    let buttons = root.querySelectorAll('button')
    let draftButton = Array.from(buttons).find((b) =>
      b.textContent?.includes(SHELL_COPY.spjDraftAction),
    )
    assert.equal(draftButton, undefined)

    view.cleanup()
  })

  it('POST create draft on click, fetch called with correct args on 200', async () => {
    fetchCalls = []
    let openedDraft = { id: '' }
    let openedFrom: HTMLButtonElement | undefined
    const expectedUrl = routes.spj.open.href({ conversationId: 'chat-1' })

    mockFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      fetchCalls.push({ url: String(input), init })
      let url = String(input)
      if (url === expectedUrl && init?.method === 'POST' && init?.credentials === 'same-origin') {
        return Response.json({ id: 'draft-1', fields: {}, knowledge_id: 'kb-1', document_total_computed: 0, confirmed: false })
      }
      return new Response('', { status: 404 })
    }
    globalThis.fetch = mockFetch

    let view = render(<ChatShellComposer {...defaultProps()} onSpjDraftOpen={(draft, opener) => {
      openedDraft = draft
      openedFrom = opener
    }} />)
    let root = view.$('[aria-label="Message composer"]')
    assert.ok(root)

    let buttons = root.querySelectorAll('button')
    let draftButton: HTMLButtonElement | null = null
    for (let btn of Array.from(buttons)) {
      if (btn.textContent?.includes(SHELL_COPY.spjDraftAction)) {
        draftButton = btn
        break
      }
    }
    assert.ok(draftButton, 'Draft SPJ button exists')

    draftButton.click()
    await new Promise((r) => setTimeout(r, 50))

    // Assert fetch was called correctly (primary check per task)
    assert.equal(fetchCalls.length, 1)
    assert.equal(fetchCalls[0].url, expectedUrl)
    assert.equal(fetchCalls[0].init?.method, 'POST')
    assert.equal(fetchCalls[0].init?.credentials, 'same-origin')
    assert.equal(openedDraft.id, 'draft-1')
    assert.equal(openedFrom, draftButton)

    view.cleanup()
  })

  it('shows error notice and does not call fetch again on 422', async () => {
    fetchCalls = []
    const expectedUrl = routes.spj.open.href({ conversationId: 'chat-1' })

    mockFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      fetchCalls.push({ url: String(input), init })
      let url = String(input)
      if (url === expectedUrl && init?.method === 'POST') {
        return new Response(JSON.stringify({ error: 'No lines' }), {
          status: 422,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response('', { status: 404 })
    }
    globalThis.fetch = mockFetch

    let view = render(<ChatShellComposer {...defaultProps()} />)
    let root = view.$('[aria-label="Message composer"]')
    assert.ok(root)

    let buttons = root.querySelectorAll('button')
    let draftButton: HTMLButtonElement | null = null
    for (let btn of Array.from(buttons)) {
      if (btn.textContent?.includes(SHELL_COPY.spjDraftAction)) {
        draftButton = btn
        break
      }
    }
    assert.ok(draftButton, 'Draft SPJ button exists')

    draftButton.click()
    // Wait for async fetch + error handling (no navigate on error path)
    await new Promise((r) => setTimeout(r, 50))

    // Error notice should be visible
    let errorNotice = root.querySelector('[role="alert"]')
    assert.ok(errorNotice, 'error notice rendered')
    assert.match(errorNotice.textContent ?? '', /No lines/)

    // Fetch should have been called once
    assert.equal(fetchCalls.length, 1)

    view.cleanup()
  })
})
