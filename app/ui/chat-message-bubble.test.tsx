/**
 * Component tests for chat thread turn markup (ChatGPT-style layout, §3.5 skin).
 *
 * Runs on node:test + the remix/component/test render harness under linkedom.
 * linkedom has no CSSOM, so a minimal CSSStyleSheet facade is installed and
 * `css()` mixin rules are asserted from `document.adoptedStyleSheets` — the
 * layout contract (right-aligned pill, flush prose) is checked against the
 * actual emitted rules, not class names.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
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
  // Event/CustomEvent/EventTarget stay as node's globals: the remix runtime
  // dispatches `new Event(...)` on node EventTargets, and linkedom events fail
  // its brand check. linkedom uses its own event classes internally either way.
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
Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: true }) })
;(dom.document as unknown as { adoptedStyleSheets: unknown[] }).adoptedStyleSheets = []

// --- dynamic imports after the shim -----------------------------------------
let { render } = await import('remix/component/test')
let { ChatMessageBubble } = await import('./chat-message-bubble.tsx')
let { SpjOutputHistory } = await import('./spj-output-history.tsx')
import type { ChatAttachment, ChatMessage } from '../utils/chat-types.ts'
import { routes } from '../routes.ts'
import { applyChatSseFrame, type ChatStreamMutableState } from '../utils/chat-stream-client.ts'
import { messagesFromPersisted } from '../utils/chat-types.ts'

function cssRuleText(): string[] {
  let sheets = (dom.document as unknown as { adoptedStyleSheets: { cssRules: { cssText: string }[] }[] })
    .adoptedStyleSheets
  return sheets.flatMap((sheet) => sheet.cssRules.map((rule) => rule.cssText))
}

/** The css() rule emitted for an element, alongside any Tailwind utilities. */
function ruleFor(el: Element | null): string {
  assert.ok(el, 'element exists')
  let mixClass = Array.from(el.classList).find(name => name.startsWith('rmxc-'))
  let rule = cssRuleText().find((text) => mixClass && text.includes(mixClass))
  assert.ok(rule !== undefined, `css() rule found for .${el.className}`)
  return rule
}

function renderMessage(message: ChatMessage) {
  return render(<ChatMessageBubble message={message} streaming={message.role === 'assistant' && !message.content} />)
}

let baseSource = {
  id: 1,
  chunk_id: 'c1',
  file_id: 'f1',
  text: 'chunk text',
  rrf_score: null,
  rerank_score: null,
  extraction_method: null,
  rank: null,
} as const

describe('ChatMessageBubble — user turn', () => {
  it('renders a right-aligned pill with no role label', () => {
    let view = renderMessage({
      localId: 'u1',
      role: 'user',
      content: 'Hello thread',
      sources: [],
    })
    let text = view.container.textContent ?? ''
    assert.ok(!text.includes('You'), `no "You" role chip, got: ${text}`)

    let li = view.$('li')
    assert.ok(li, 'turn is a list item')
    let paragraph = li!.querySelector('p')
    assert.ok(paragraph, 'user text renders as a <p> inside the pill')
    assert.equal(paragraph!.textContent, 'Hello thread')

    let rowRule = ruleFor(li)
    assert.ok(rowRule.includes('flex-end'), `user row right-aligns the pill, got: ${rowRule}`)
    view.cleanup()
  })

  it('styles the pill as a large-radius surface, not a bordered card', () => {
    let view = renderMessage({
      localId: 'u1',
      role: 'user',
      content: 'Hello thread',
      sources: [],
    })
    let pill = view.$('li')!.firstElementChild
    let pillRule = ruleFor(pill)
    assert.ok(pillRule.includes('--radius-oai-4xl'), `pill uses the large radius token, got: ${pillRule}`)
    assert.ok(pillRule.includes('--color-oai-bg-tertiary'), `pill uses the shell surface token, got: ${pillRule}`)
    view.cleanup()
  })
})

describe('ChatMessageBubble — assistant turn', () => {
  it('keeps the streaming token static with reduced motion and removes it on done', async () => {
    let message: ChatMessage = { localId: 'stream', role: 'assistant', content: 'Partial answer', sources: [] }
    let streaming = true
    let update: () => void = () => {}
    function Turn(handle: import('remix/component').Handle) {
      update = () => handle.update()
      return () => <ChatMessageBubble message={message} streaming={streaming} />
    }
    let view = render(<Turn />)
    let token = view.$('.assistant-response p [data-streaming-token]')
    assert.ok(token)
    assert.equal(token.style.opacity, '')
    assert.equal(view.$('button[aria-label="Copy response"]'), null)
    streaming = false
    await view.act(update)
    assert.equal(view.$('[data-streaming-token]'), null)
    assert.ok(view.$('button[aria-label="Copy response"]'))
    view.cleanup()
  })

  it('renders flush prose with no role label and no card', () => {
    let view = renderMessage({
      localId: 'a1',
      role: 'assistant',
      content: 'Answer text',
      sources: [],
    })
    let text = view.container.textContent ?? ''
    assert.ok(!text.includes('Assistant'), `no "Assistant" role chip, got: ${text}`)

    let li = view.$('li')
    assert.ok(li, 'turn is a list item')
    let proseRule = ruleFor(li!.firstElementChild)
    assert.ok(proseRule.length > 0, 'assistant prose carries a css() mixin')
    assert.ok(!proseRule.includes('border'), `no card border, got: ${proseRule}`)
    assert.ok(!proseRule.includes('background'), `no card fill, got: ${proseRule}`)
    view.cleanup()
  })

  it('keeps inline citation chips', () => {
    let message: ChatMessage = {
      localId: 'a1',
      role: 'assistant',
      content: '',
      sources: [],
    }
    let state: ChatStreamMutableState = {
      messages: [message], conversationId: null, conversationTitle: null, streamError: null,
    }
    applyChatSseFrame('sources', { sources: [baseSource] }, state, 0)
    applyChatSseFrame('token', { delta: 'Alpha [1] beta' }, state, 0)
    let view = renderMessage(state.messages[0])
    let chip = Array.from(view.$$('button')).find((b) => b.textContent === '[1]')
    assert.ok(chip, 'citation chip rendered inline')
    assert.match(view.$('[aria-label="Sources"] button')?.textContent ?? '', /\[1\] Attached file/)
    view.cleanup()
  })

  it('renders markdown blocks instead of raw syntax', () => {
    let view = renderMessage({
      localId: 'a1',
      role: 'assistant',
      content: '## Ringkasan\n\n- poin satu\n\n```txt\nSPJ-01\n```',
      sources: [],
    })
    assert.ok(view.$('h2'), 'heading rendered as element')
    assert.equal(view.$('h2')?.textContent, 'Ringkasan')
    assert.ok(view.$('ul'), 'list rendered')
    assert.ok(view.$('pre code'), 'code block rendered')
    assert.ok(
      !(view.container.textContent ?? '').includes('##'),
      'no raw markdown syntax leaked',
    )
    view.cleanup()
  })

  it('shows a quiet Thinking… placeholder while streaming', () => {
    let view = renderMessage({
      localId: 'a1',
      role: 'assistant',
      content: '',
      sources: [],
    })
    assert.match(view.container.textContent ?? '', /Thinking…/)
    view.cleanup()
  })

  it('marks incomplete turns accessibly (sr-only, not a loud suffix)', () => {
    let view = renderMessage({
      localId: 'a1',
      role: 'assistant',
      content: 'Partial answer',
      sources: [],
      incomplete: true,
    })
    let text = view.container.textContent ?? ''
    assert.ok(!text.includes('· incomplete'), `old visible suffix removed, got: ${text}`)
    let sr = view.container.querySelector('.sr-only')
    assert.ok(sr, 'sr-only incomplete note present')
    assert.match(sr!.textContent ?? '', /incomplete/i)
    view.cleanup()
  })
})

describe('ChatMessageBubble — hydrated SPJ outputs', () => {
  it('links historic Office and PDF versions to their original conversation reviewer', () => {
    let view = render(<SpjOutputHistory conversationId="chat-1" outputs={[
      { id: 'old', version: 1, files: [{ kind: 'docx', filename: 'Draft.docx', size: 1, href: '' }, { kind: 'pdf', filename: 'Receipt.pdf', size: 1, href: '' }] },
      { id: 'new', version: 2, files: [{ kind: 'xlsx', filename: 'Budget.xlsx', size: 1, href: '' }] },
    ]} />)
    let summary = view.$('details summary')
    assert.match(summary?.textContent ?? '', /Versi sebelumnya/)
    for (let [filename, preview] of [['Budget', 'spj:new:xlsx'], ['Draft', 'spj:old:docx'], ['Receipt', 'spj:old:pdf']]) {
      let href = view.$(`a[aria-label="Open ${filename}"]`)?.getAttribute('href')
      assert.ok(href)
      let url = new URL(href, 'http://localhost')
      assert.equal(url.pathname, routes.chat.show.href({ conversationId: 'chat-1' }))
      assert.equal(url.searchParams.get('preview'), preview)
      assert.equal(url.searchParams.get('view'), 'split')
    }
    view.cleanup()
  })

  it('renders three accessible download cards from a persisted assistant message', () => {
    let output = { id: 'out-1', version: 2, files: [
      { kind: 'xlsx' as const, filename: 'SPBY-v2.xlsx', size: 120, href: '' },
      { kind: 'docx' as const, filename: 'SPJ-v2.docx', size: 130, href: '' },
      { kind: 'pdf' as const, filename: 'Draft-SPJ-v2.pdf', size: 140, href: '' },
    ] }
    let [message] = messagesFromPersisted([{
      id: 'm1', conversation_id: 'c1', role: 'assistant', content: 'Draft SPJ v2 siap diunduh.',
      sources: [], spj_output: output, created_at: 1,
    }])
    let view = renderMessage(message)
    let links = view.container.querySelectorAll('a[download]')
    assert.equal(links.length, 3)
    assert.match(view.container.textContent ?? '', /Spreadsheet · XLSX · v2/)
    assert.ok(view.$('button[aria-label="Open Draft-SPJ-v2"]'))
    assert.equal(view.$('button[aria-label^="Preview"]'), null)
    assert.equal(view.container.querySelectorAll('button[aria-label^="Open "]').length, 3)
    for (let filename of ['SPBY-v2.xlsx', 'SPJ-v2.docx', 'Draft-SPJ-v2.pdf']) {
      assert.ok(Array.from(links).some((link) => link.getAttribute('aria-label') === `Download ${filename}`))
    }
    view.cleanup()
  })
})

describe('ChatMessageBubble — user attachment thumbs', () => {
  let imageAtt: ChatAttachment = {
    file_id: 'file-img',
    filename: 'receipt.png',
    content_type: 'image/png',
    extraction_method: 'ocr:tesseract',
    ocr_confidence: 91.5,
    text_excerpt: null,
  }
  let textAtt: ChatAttachment = {
    file_id: 'file-txt',
    filename: 'notes.txt',
    content_type: 'text/plain',
    extraction_method: 'text_layer',
    ocr_confidence: null,
    text_excerpt: 'alpha beta',
  }

  it('renders no attachment list when a user turn has none (markup unchanged)', () => {
    let view = renderMessage({
      localId: 'u1',
      role: 'user',
      content: 'Hello thread',
      sources: [],
    })
    let list = view.container.querySelector('ul[aria-label="Attached files"]')
    assert.equal(list, null)
    view.cleanup()
  })

  it('renders one thumb per attachment; images load via the blob-content route', () => {
    let view = renderMessage({
      localId: 'u2',
      role: 'user',
      content: 'Could you do retrieval from both images?',
      sources: [],
      attachments: [imageAtt, textAtt],
    })
    let thumbs = Array.from(view.container.querySelectorAll('ul[aria-label="Attached files"] button'))
    assert.equal(thumbs.length, 2)
    let img = view.container.querySelector('ul[aria-label="Attached files"] img')
    assert.ok(img)
    assert.match(img!.getAttribute('src') ?? '', /\/files\/file-img\/content$/)
    assert.equal(img!.getAttribute('alt'), 'receipt.png')
    assert.ok(view.$('ul[aria-label="Attached files"] ~ [data-user-bubble]'))
    view.cleanup()
  })

  it('keeps the thumbnail contract: wrapped 56px tiles + popover backdrop', () => {
    let view = renderMessage({
      localId: 'u3',
      role: 'user',
      content: 'Hi',
      sources: [],
      attachments: [imageAtt, textAtt],
    })
    let ul = view.container.querySelector('ul[aria-label="Attached files"]')!
    let ulRule = ruleFor(ul)
    assert.ok(ulRule.includes('wrap'), `thumb row wraps, got: ${ulRule}`)
    let thumb = ul.querySelector('button[aria-label^="Preview"]')!.parentElement!
    let thumbRule = ruleFor(thumb)
    assert.ok(thumbRule.includes('56px'), `thumb is a 56px tile, got: ${thumbRule}`)
    let backdrop = view.container.querySelector('div[popover="auto"]')!
    let backdropRule = ruleFor(backdrop)
    assert.ok(
      backdropRule.includes(':popover-open'),
      `popover centering gated on :popover-open, got: ${backdropRule}`,
    )
    view.cleanup()
  })
})

describe('ChatMessageBubble — user turn actions', () => {
  let DomEvent = (dom as unknown as { Event: typeof Event }).Event
  function fire(el: Element, type: string, props: Record<string, unknown> = {}) {
    let event = new DomEvent(type, { bubbles: true, cancelable: true })
    for (let [key, value] of Object.entries(props)) Object.defineProperty(event, key, { value })
    el.dispatchEvent(event)
  }
  let prompt: ChatMessage = { localId: 'u1', role: 'user', content: 'Hello thread', sources: [] }

  it('offers Retry, Edit and Copy; Retry resends the same text', async () => {
    let sent: string[] = []
    let view = render(<ChatMessageBubble message={prompt} onResend={(text) => sent.push(text)} />)
    let labels = Array.from(view.$$('[data-user-actions] button')).map((b) => b.getAttribute('aria-label'))
    assert.deepEqual(labels, ['Retry', 'Edit message', 'Copy message'])
    await view.act(() => (view.$('button[aria-label="Retry"]') as HTMLButtonElement).click())
    assert.deepEqual(sent, ['Hello thread'])
    view.cleanup()
  })

  it('keeps only Copy when the turn cannot be resent (streaming or before an SPJ package)', () => {
    let view = render(<ChatMessageBubble message={prompt} />)
    let labels = Array.from(view.$$('[data-user-actions] button')).map((b) => b.getAttribute('aria-label'))
    assert.deepEqual(labels, ['Copy message'])
    view.cleanup()
  })

  it('edits inline: Send resends the trimmed text, an empty draft cannot be sent', async () => {
    let sent: string[] = []
    let view = render(<ChatMessageBubble message={prompt} onResend={(text) => sent.push(text)} />)
    await view.act(() => (view.$('button[aria-label="Edit message"]') as HTMLButtonElement).click())
    let field = view.$('textarea[aria-label="Edit message"]') as HTMLTextAreaElement
    assert.equal(field.value, 'Hello thread')
    assert.equal(view.$('[data-user-bubble]'), null, 'pill is replaced by the editor')
    assert.equal(view.$('[data-user-actions]'), null, 'actions hide while editing')

    field.value = '   '
    await view.act(() => fire(field, 'input'))
    assert.equal((view.$('button[type="submit"]') as HTMLButtonElement).disabled, true)
    await view.act(() => fire(view.$('form[data-user-editor]')!, 'submit'))
    assert.deepEqual(sent, [])

    field.value = '  Revised question  '
    await view.act(() => fire(field, 'input'))
    assert.equal((view.$('button[type="submit"]') as HTMLButtonElement).disabled, false)
    await view.act(() => fire(view.$('form[data-user-editor]')!, 'submit'))
    assert.deepEqual(sent, ['Revised question'])
    assert.equal(view.$('form[data-user-editor]'), null)
    view.cleanup()
  })

  it('Escape and Cancel leave the turn untouched', async () => {
    let sent: string[] = []
    let view = render(<ChatMessageBubble message={prompt} onResend={(text) => sent.push(text)} />)
    await view.act(() => (view.$('button[aria-label="Edit message"]') as HTMLButtonElement).click())
    await view.act(() => fire(view.$('textarea')!, 'keydown', { key: 'Escape' }))
    assert.equal(view.$('[data-user-bubble] p')?.textContent, 'Hello thread')

    await view.act(() => (view.$('button[aria-label="Edit message"]') as HTMLButtonElement).click())
    let cancel = Array.from(view.$$('form[data-user-editor] button')).find((b) => b.textContent === 'Cancel') as HTMLButtonElement
    await view.act(() => cancel.click())
    assert.ok(view.$('[data-user-bubble]'))
    assert.deepEqual(sent, [])
    view.cleanup()
  })

  it('copies the prompt text and confirms it', async () => {
    let copied: string[] = []
    Object.defineProperty(globalThis.navigator, 'clipboard', {
      value: { writeText: async (text: string) => { copied.push(text) } },
      configurable: true,
    })
    let view = render(<ChatMessageBubble message={prompt} />)
    await view.act(async () => (view.$('button[aria-label="Copy message"]') as HTMLButtonElement).click())
    await new Promise((resolve) => setTimeout(resolve, 0))
    assert.deepEqual(copied, ['Hello thread'])
    assert.equal(view.$('[data-user-actions] [role="status"]')?.textContent, 'Copied')
    view.cleanup()
    Reflect.deleteProperty(globalThis.navigator, 'clipboard')
  })
})
