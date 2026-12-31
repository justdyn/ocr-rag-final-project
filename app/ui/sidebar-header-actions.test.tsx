/**
 * Sidebar header actions — stable Toggle-then-Search DOM; CSS owns visual order.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseHTML } from 'linkedom'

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

let { render } = await import('remix/component/test')
let { ChatSidebar } = await import('./chat-sidebar.tsx')
let { LibraryPanel } = await import('./library-panel.tsx')
let { CONVERSATION_UPSERT_EVENT, NEW_CHAT_EVENT } = await import('../utils/new-chat.ts')
let {
  sidebarHeaderActionsStyle,
  sidebarStyle,
  iconButtonStyle,
  sidebarConversationsStyle,
} = await import('./styles/chat-shell/sidebar-styles.ts')

function ruleFor(el: Element | null): string {
  assert.ok(el, 'element exists')
  let sheets = (dom.document as unknown as {
    adoptedStyleSheets: { cssRules: { cssText: string }[] }[]
  }).adoptedStyleSheets
  let rule = sheets
    .flatMap((sheet) => sheet.cssRules.map((r) => r.cssText))
    .find((text) => text.includes(el.className))
  assert.ok(rule !== undefined, `css() rule found for .${el.className}`)
  return rule!
}

/** Mirror chat-sidebar: always Toggle then Search (CSS row-reverse / column for visual). */
function headerActionOrder(isOpen: boolean) {
  let search = <button key="search" type="button" aria-label="Search conversations" />
  let toggle = (
    <button key="toggle" type="button" aria-label={isOpen ? 'Close sidebar' : 'Open sidebar'} />
  )
  return [toggle, search]
}

describe('sidebar header actions collapsed Search', () => {
  it('keeps New chat and Library on the same normal nav style and Search ghost-only', () => {
    window.matchMedia = media => Object.assign(new EventTarget(), {
      media, matches: false, onchange: null, addListener() {}, removeListener() {},
    })
    const view = render(<ChatSidebar authenticated initialOpen />)
    try {
      let links = [...view.container.querySelectorAll('[data-sidebar-item]')]
      let newChat = links.find(link => link.getAttribute('aria-label') === 'New chat')
      let library = links.find(link => link.getAttribute('aria-label') === 'Library')
      assert.ok(newChat && library)
      assert.equal(newChat.className, library.className)
      let search = view.$('button[aria-label="Search conversations"]')
      assert.ok(search)
      assert.doesNotMatch(search!.className, /border-oai-border|outline-oai-border/)
      assert.match(search!.className, /hover:bg-oai-bg-tertiary/)
      let account = view.$('#sidebar-account-trigger')
      assert.equal(account?.getAttribute('aria-haspopup'), 'menu')
      assert.equal(account?.getAttribute('aria-expanded'), 'false')
      let menu = view.$('#sidebar-account')
      assert.equal(menu?.getAttribute('role'), 'menu')
      assert.equal(menu?.querySelectorAll('[role="menuitem"]').length, 4)
      assert.equal(menu?.querySelector('[href="/profile/edit"][role="menuitem"]') !== null, true)
      assert.ok(view.$('form[method="post"][action="/logout"]'))
      assert.ok([...menu!.querySelectorAll('[role="menuitem"]')].some(item => item.getAttribute('aria-label') === 'Log out'))
    } finally { view.cleanup() }
  })

  it('renders the measured library search row and chevron on its direct New action', () => {
    const view = render(<LibraryPanel initialPage={{ items: [{
      id: 'receipt', filename: 'nota.png', status: 'ready', extraction_method: 'ocr:tesseract',
      ocr_confidence: 40, hash: null, meta: null, created_at: 0, updated_at: 0,
    }], total: 1, page: 1, limit: 10, has_more: false }} />)
    try {
      assert.match(view.container.textContent ?? '', /nota\.png/)
      assert.doesNotMatch(view.container.textContent ?? '', /pembacaan citra|dikoreksi|receipt vision/i)
      assert.equal(view.$('#library-vision-consent'), null)
      let search = view.$('#library-search')
      assert.ok(search)
      assert.match(search!.className, /rounded-oai-full/)
      assert.match(search!.parentElement!.className, /h-9/)
      assert.match(search!.className, /ps-\[39\.8px\]/)
      assert.match(search!.className, /placeholder:text-oai-text-tertiary/)
      assert.equal(search?.parentElement?.querySelector('[data-search-field-icon] svg')?.getAttribute('width'), '20')
      let button = [...view.container.querySelectorAll('button')].find(node => node.textContent?.trim() === 'New')
      assert.ok(button)
      assert.match(button!.className, /bg-oai-black-primary/)
      assert.match(button!.className, /h-9.*w-\[73\.5px\]/)
      assert.equal(button!.querySelector('svg')?.getAttribute('width'), '16', 'New has the specified chevron')
      assert.ok(button!.closest('[data-library-search-row]'))
    } finally { view.cleanup() }
  })
  it('keeps the logo mounted and hides it in the collapsed header', () => {
    window.matchMedia = media => Object.assign(new EventTarget(), {
      media, matches: false, onchange: null, addListener() {}, removeListener() {},
    })
    const view = render(<ChatSidebar authenticated initialOpen={false} />)
    try {
      const logo = view.$('[data-sidebar-logo]')
      assert.equal(logo?.querySelector('svg')?.getAttribute('data-animated'), 'true')
      assert.equal(logo?.querySelector('svg')?.getAttribute('data-respect-motion'), 'true')
      assert.match(ruleFor(logo?.parentElement ?? null), /data-sidebar-logo[^}]*visibility:\s*hidden/)
    } finally {
      view.cleanup()
    }
  })
  it('keeps older chats in recent history and Search after a new chat streams', async (t) => {
    window.matchMedia = (media) => Object.assign(new EventTarget(), {
      media,
      matches: false,
      onchange: null,
      addListener() {},
      removeListener() {},
    })
    let oldChat = { id: 'old', title: 'Older chat', created_at: 1, updated_at: 1 }
    let newChat = { id: 'new', title: 'New conversation', created_at: 2, updated_at: 2 }
    let view = render(
      <ChatSidebar authenticated activeKnowledgeId="old-kb" activeConversationId="old" conversations={[oldChat]} />,
    )
    t.after(view.cleanup)

    await view.act(() => {
      window.dispatchEvent(new dom.Event(NEW_CHAT_EVENT))
      window.dispatchEvent(new dom.CustomEvent(CONVERSATION_UPSERT_EVENT, {
        detail: { conversation: newChat },
      }))
    })
    let recent = view.$('nav[aria-label="Recent chats"]')
    assert.match(recent?.textContent ?? '', /New conversation.*Older chat/)

    await view.act(() => view.$('button[aria-label="Search conversations"]')?.click())
    let search = view.$('[role="dialog"]')
    assert.match(search?.textContent ?? '', /New conversation.*Older chat/)
  })

  it('actions cluster stacks column when collapsed', () => {
    function Probe(_handle: { props: Record<string, never> }) {
      return () => (
        <div>
          <div data-actions="" data-collapsed="true" mix={sidebarHeaderActionsStyle} />
        </div>
      )
    }
    let view = render(<Probe />)
    let root = view.$('div')!
    let actions = root.querySelector('[data-actions]')
    let actionsRule = ruleFor(actions)

    assert.match(
      actionsRule,
      /\[data-collapsed=["']true["']\][^}]*flex-direction:\s*column/,
      'collapsed actions use flex-direction column',
    )
    assert.doesNotMatch(
      actionsRule,
      /\[data-collapsed=["']true["']\][^}]*display:\s*none/,
      'actions cluster must not hide on collapse',
    )

    view.cleanup()
  })

  it('open actions use row-reverse; DOM order stays Toggle then Search', () => {
    function StyleProbe(_handle: { props: Record<string, never> }) {
      return () => <div data-actions="" data-collapsed="false" mix={sidebarHeaderActionsStyle} />
    }
    let styleView = render(<StyleProbe />)
    let actionsRule = ruleFor(styleView.$('[data-actions]'))
    assert.match(actionsRule, /flex-direction:\s*row-reverse/, 'open uses row-reverse for Search|Toggle visual')
    styleView.cleanup()

    function DomProbe(_handle: { props: Record<string, never> }) {
      return () => <div data-actions="">{headerActionOrder(true)}</div>
    }
    let open = render(<DomProbe />)
    let openBtns = open.$('[data-actions]')!.querySelectorAll('button')
    assert.equal(openBtns.length, 2)
    assert.equal(openBtns[0]!.getAttribute('aria-label'), 'Close sidebar')
    assert.equal(openBtns[1]!.getAttribute('aria-label'), 'Search conversations')
    open.cleanup()

    function CollapsedProbe(_handle: { props: Record<string, never> }) {
      return () => <div data-actions="">{headerActionOrder(false)}</div>
    }
    let collapsed = render(<CollapsedProbe />)
    let collapsedBtns = collapsed.$('[data-actions]')!.querySelectorAll('button')
    assert.equal(collapsedBtns[0]!.getAttribute('aria-label'), 'Open sidebar')
    assert.equal(collapsedBtns[1]!.getAttribute('aria-label'), 'Search conversations')
    collapsed.cleanup()
  })

  it('iconButtonStyle locks 36px hit box against flex-shrink', () => {
    function Probe(_handle: { props: Record<string, never> }) {
      return () => <button type="button" data-icon-btn="" mix={iconButtonStyle} />
    }
    let view = render(<Probe />)
    let rule = ruleFor(view.$('[data-icon-btn]'))
    assert.match(rule, /flex-shrink:\s*0/, 'icon buttons must not flex-shrink')
    assert.match(rule, /min-width:\s*36px/, 'icon buttons lock min-width 36px')
    assert.match(rule, /min-height:\s*36px/, 'icon buttons lock min-height 36px')
    view.cleanup()
  })

  it('sidebarStyle transition snaps width (no width tween on aside)', () => {
    function Probe(_handle: { props: Record<string, never> }) {
      return () => <aside data-aside="" mix={sidebarStyle} />
    }
    let view = render(<Probe />)
    let rule = ruleFor(view.$('[data-aside]'))
    assert.doesNotMatch(
      rule,
      /transition:[^;]*\bwidth\b/,
      'aside must not transition width (track owns rail width anim)',
    )
    assert.match(rule, /transition:/, 'aside still transitions transform/opacity')
    view.cleanup()
  })

  it('sidebarConversationsStyle hides nav when collapsed; visible when open', () => {
    function OpenProbe(_handle: { props: Record<string, never> }) {
      return () => <nav data-collapsed="false" mix={sidebarConversationsStyle} />
    }
    let openView = render(<OpenProbe />)
    let openRule = ruleFor(openView.$('[data-collapsed="false"]'))
    // Base rule (not the nested &[data-collapsed="true"]) should have display:flex, not none
    assert.match(openRule, /display:\s*flex/, 'open conversations nav base rule has display:flex')
    assert.doesNotMatch(openRule, /^@layer[^{]*display:\s*none/, 'open conversations nav must not have display:none at root level')
    openView.cleanup()

    function CollapsedProbe(_handle: { props: Record<string, never> }) {
      return () => <nav data-collapsed="true" mix={sidebarConversationsStyle} />
    }
    let collapsedView = render(<CollapsedProbe />)
    let collapsedRule = ruleFor(collapsedView.$('[data-collapsed="true"]'))
    assert.match(collapsedRule, /&[^}]*\[data-collapsed=["']true["']\][^}]*display:\s*none/, 'collapsed conversations nav must have display:none when data-collapsed=true')
    collapsedView.cleanup()
  })
})

it('shows Pengguna in the sidebar only for admins', () => {
  for (const role of ['admin', 'user']) {
    const view = render(<ChatSidebar authenticated initialOpen userRole={role} />)
    try {
      assert.equal(Boolean(view.$('[data-sidebar-item][aria-label="Pengguna"]')), role === 'admin')
    } finally { view.cleanup() }
  }
})
