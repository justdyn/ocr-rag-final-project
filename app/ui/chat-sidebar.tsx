import { scrollFade } from '../utils/scroll-fade.ts'
import { clientEntry, on, ref, type Handle, type SerializableProps } from 'remix/component'
import { routes } from '../routes.ts'
import { SHELL_COPY } from '../utils/chat-shell-copy.ts'
import { NAV_DRAWER_QUERY, SIDEBAR_OPEN_EVENT } from '../utils/chat-shell-sidebar.ts'
import { parseSidebarPref, serializeSidebarPref, sidebarCookie, SIDEBAR, type SidebarPref } from '../utils/sidebar-pref.ts'
import { shellChatHref } from '../utils/chat-shell-urls.ts'
import { trapTab } from '../utils/modal-focus.ts'
import type { ConversationSummary } from '../utils/chat-types.ts'
import {
  CONVERSATION_UPSERT_EVENT, conversationLabel, dispatchConversationUpsert,
  NEW_CHAT_EVENT, upsertConversationList, type ConversationUpsertDetail,
} from '../utils/new-chat.ts'
import {
  sidebarBackdropStyle, sidebarConversationsStyle, sidebarFooterNavStyle, sidebarHeaderActionsStyle,
  sidebarHeaderStyle, sidebarNavStyle, sidebarSpacerStyle,
  sidebarStyle, sidebarItemLabelStyle, sidebarItemRenameInputStyle, sidebarItemStyle,
  sidebarTrackStyle, sidebarSectionLabelStyle, accountWrapStyle,
} from './styles/chat-shell/sidebar-styles.ts'
import { TenshoSvg } from './tensho-svg.tsx'
import { Icon } from './icons.tsx'
import { accountAvatar, accountDisplayName } from './chat-shell/sidebar-account.tsx'
import { SettingsModal } from './settings-modal.tsx'
import { ConversationSearchModal } from './conversation-search-modal.tsx'
import { SidebarCta } from './chat-shell/sidebar-cta.tsx'
import { SidebarNavItem, type ShellNavItem } from './chat-shell/sidebar-nav-item.tsx'
import { SidebarResize } from './chat-shell/sidebar-resize.tsx'
import { Menu } from './primitives/menu.tsx'
import { Dialog } from './primitives/dialog.tsx'
import { Tooltip } from './primitives/tooltip.tsx'

export type ShellActiveNav = 'chat' | 'library' | 'admin-users' | 'profile' | 'help'

export interface ChatSidebarProps extends SerializableProps {
  initialOpen?: boolean
  sidebarPref?: SidebarPref
  authenticated?: boolean
  activeNav?: ShellActiveNav
  activeKnowledgeId?: string | null
  activeConversationId?: string | null
  conversations?: ConversationSummary[]
  userName?: string
  userEmail?: string
  userRole?: string
  userProfileImageUrl?: string | null
}

function buildPrimaryNav(
  authenticated: boolean,
  activeNav: ShellActiveNav,
  activeConversationId: string | null,
  userRole?: string,
): ShellNavItem[] {
  return [
    {
      href: routes.home.href(),
      icon: 'ComposeEditSquare',
      label: SHELL_COPY.newChat,
      active: activeNav === 'chat' && (!authenticated || !activeConversationId),
      resetChatOnSamePath: true,
    },
    {
      href: routes.library.index.href(),
      icon: 'BookOpen',
      label: SHELL_COPY.library,
      active: activeNav === 'library',
    },
    ...(userRole === 'admin' ? [{ href: routes.adminUsers.index.href(), icon: 'User' as const, label: SHELL_COPY.adminUsers.title, active: activeNav === 'admin-users' }] : []),
  ]
}


export const ChatSidebar = clientEntry(import.meta.url, function ChatSidebar(handle: Handle<ChatSidebarProps>) {
    let pref = handle.props.sidebarPref ?? { ...parseSidebarPref(), collapsed: handle.props.initialOpen === false }
    let activeConversationId = handle.props.activeConversationId ?? null
    let conversations = [...(handle.props.conversations ?? [])]
    let appliedConversationId = handle.props.activeConversationId
    let appliedConversations = handle.props.conversations
    let editingId: string | null = null
    let renameInputEl: HTMLInputElement | null = null
    let track: HTMLDivElement | undefined
    let mobile = false
    let drawer = false
    let drawerOpener: HTMLElement | null = null
    let searchOpener: HTMLElement | null = null
    let settingsOpener: HTMLElement | null = null
    let helpOpener: HTMLElement | null = null
    let signOutForm: HTMLFormElement | undefined
    let accountTrigger: HTMLElement | null = null

    function commit(next: SidebarPref) {
      pref = next
      let shell = track?.closest<HTMLElement>('[data-shell]')
      shell?.style.setProperty('--sidebar-w', (next.collapsed ? SIDEBAR.rail : next.width) + 'px')
      if (shell) shell.dataset.sidebarCollapsed = String(next.collapsed)
      document.cookie = sidebarCookie + '=' + encodeURIComponent(serializeSidebarPref(next)) + '; Path=/; SameSite=Lax; Max-Age=31536000'
      window.dispatchEvent(new Event('tensho:sidebar-resize'))
      handle.update()
    }

    function setDrawer(next: boolean) {
      drawer = next
      handle.update()
      if (next) handle.queueTask(() => track?.querySelector<HTMLElement>('[aria-label="Close sidebar"]')?.focus())
      else drawerOpener?.focus()
    }

    function startRename(id: string) {
      editingId = id
      handle.update()
      handle.queueTask(() => { renameInputEl?.focus(); renameInputEl?.select() })
    }

    function commitRename(id: string, rawTitle: string) {
      if (editingId !== id) return
      let row = conversations.find((item) => item.id === id)
      if (!row) {
        editingId = null
        handle.update()
        return
      }
      let title = rawTitle.trim()
      if (!title || title === (row.title ?? '').trim()) {
        // Empty → cancel (BFF 400s on blank anyway); unchanged → exit without PATCH.
        editingId = null
        handle.update()
        return
      }
      let previous = { ...row }
      editingId = null
      let renamed = { ...row, title, title_source: 'manual' }
      dispatchConversationUpsert({ conversation: renamed, activate: false })
      fetch(routes.chat.rename.href({ conversationId: id }), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
        credentials: 'same-origin',
      }).then((response) => {
        if (response.ok) return
        throw new Error(`rename failed: ${response.status}`)
      }).catch(() => {
        if (conversations.find((item) => item.id === id) === renamed) {
          dispatchConversationUpsert({ conversation: previous, activate: false })
        }
      })
    }


    if (typeof window !== 'undefined') {
      let query = window.matchMedia(NAV_DRAWER_QUERY)
      const listen = { signal: handle.signal }
      function syncViewport() {
        mobile = query.matches
        if (!mobile) drawer = false
        handle.update()
      }
      handle.queueTask(syncViewport)
      query.addEventListener('change', syncViewport, listen)
      window.addEventListener(SIDEBAR_OPEN_EVENT, () => {
        drawerOpener = document.activeElement as HTMLElement | null
        if (query.matches) setDrawer(true)
        else commit({ ...pref, collapsed: false })
      }, listen)
      window.addEventListener(NEW_CHAT_EVENT, () => {
        activeConversationId = null
        handle.update()
      }, listen)
      window.addEventListener(CONVERSATION_UPSERT_EVENT, event => {
        let detail = (event as CustomEvent<ConversationUpsertDetail>).detail
        if (!detail?.conversation?.id) return
        if (detail.activate !== false) activeConversationId = detail.conversation.id
        conversations = upsertConversationList(conversations, detail.conversation)
        handle.update()
      }, listen)
      window.addEventListener('keydown', event => {
        if (event.defaultPrevented || searchOpener || settingsOpener || helpOpener) return
        if (event.key === 'Escape' && editingId !== null) {
          editingId = null
          handle.update()
        } else if (drawer && event.key === 'Escape') {
          event.preventDefault()
          setDrawer(false)
        } else if (drawer && track) trapTab(event, track)
      }, listen)
    }

    return () => {
      let props = handle.props
      if (props.activeConversationId !== appliedConversationId) {
        appliedConversationId = props.activeConversationId
        activeConversationId = appliedConversationId ?? null
        if (drawer) setDrawer(false)
      }
      if (props.conversations !== appliedConversations) {
        appliedConversations = props.conversations
        conversations = [...(appliedConversations ?? [])]
      }

      let {
        authenticated = false, activeNav = 'chat', userName = '', userEmail = '', userProfileImageUrl,
      } = props
      let compact = !mobile && pref.collapsed
      let isOpen = mobile ? drawer : !compact
      let displayName = accountDisplayName(userName, userEmail)
      let searchCanOpen = authenticated && conversations.length > 0
      function openSearch(event: MouseEvent) {
        searchOpener = event.currentTarget as HTMLElement
        handle.update()
      }
      function toggle() {
        if (mobile) setDrawer(!drawer)
        else commit({ ...pref, collapsed: !pref.collapsed })
      }

      return <>
        <button type="button" aria-label="Close sidebar backdrop" tabIndex={-1}
          data-open={String(drawer)} mix={[sidebarBackdropStyle, on('click', () => setDrawer(false))]} />
        <div data-sidebar-track="" data-open={String(isOpen)} data-drawer-open={String(drawer)}
          inert={mobile && !drawer}
          role={drawer ? 'dialog' : undefined} aria-modal={drawer || undefined} aria-label={drawer ? 'Chat navigation' : undefined}
          mix={[sidebarTrackStyle, ref(node => { track = node })]}>
          <aside id="chat-navigation" data-open={String(isOpen)} data-drawer-open={String(drawer)}
            aria-label="Chat navigation" mix={sidebarStyle}>
            <div data-collapsed={String(compact)} mix={sidebarHeaderStyle}>
              <a href={routes.home.href()} aria-label="Home" data-sidebar-logo=""
                className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-oai-md px-oai-4 text-oai-text-primary focus-visible:outline-2 focus-visible:outline-oai-accent-blue">
                <TenshoSvg animated={false} className="h-auto w-24 shrink-0" />
              </a>
              <div data-collapsed={String(compact)} mix={sidebarHeaderActionsStyle}>
                <Tooltip id="sidebar-toggle-help" label={isOpen ? 'Close sidebar' : 'Open sidebar'}
                  description={isOpen ? 'Close sidebar' : 'Open sidebar'} side="end"
                  icon={<Icon name="Sidebar" size={24} />} onClick={toggle} />
                <span hidden={!searchCanOpen}>
                  <Tooltip id="sidebar-search-help" label={SHELL_COPY.conversationSearchLabel}
                    description={SHELL_COPY.conversationSearchLabel} side="end"
                    icon={<Icon name="Search" size={20} />} variant="ghost" onClick={openSearch} />
                </span>
              </div>
            </div>
            <nav data-sidebar-nav="" mix={sidebarNavStyle}>
              {buildPrimaryNav(authenticated, activeNav, activeConversationId, props.userRole).map(item => (
                <SidebarNavItem key={item.label} {...item} />
              ))}
            </nav>
            <nav data-sidebar-nav="" data-lenis-prevent="" aria-label={SHELL_COPY.conversations}
              inert={compact} data-sidebar-label="" data-collapsed={String(!searchCanOpen)} className="hide-scrollbar sidebar-recents-fade" mix={[sidebarConversationsStyle, ref(observeRecentScroll)]}>
              <p mix={sidebarSectionLabelStyle}>{SHELL_COPY.conversations}</p>
              {conversations.map(row => {
                let label = conversationLabel(row)
                let active = activeConversationId === row.id && activeNav === 'chat'
                return <div key={row.id} className="group/row relative shrink-0">
                  <a href={shellChatHref(row.id)} data-sidebar-item="" aria-current={active ? 'page' : undefined}
                    aria-label={label} title={label} className="pe-10!"
                    mix={[sidebarItemStyle, on('dblclick', () => startRename(row.id))]}>
                    <span data-sidebar-label="" mix={sidebarItemLabelStyle}>{label}</span>
                  </a>
                  {editingId === row.id ? <input type="text" defaultValue={row.title ?? ''} maxLength={200}
                    aria-label="Rename conversation" className="absolute inset-y-0 start-0 end-9"
                    mix={[sidebarItemRenameInputStyle, ref(node => { renameInputEl = node }),
                      on('keydown', event => {
                        if (event.key === 'Escape') { editingId = null; handle.update() }
                        if (event.key === 'Enter') commitRename(row.id, event.currentTarget.value)
                      }), on('blur', event => commitRename(row.id, event.currentTarget.value))]} />
                    : <div className="absolute inset-y-0 end-0 flex items-center pointer-fine:opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 any-pointer-coarse:opacity-100">
                      <Menu id={'conversation-menu-' + row.id} label={'Actions for ' + label}
                        triggerContent={<Icon name="DotsHorizontal" size={18} />}
                        triggerClassName="grid size-9 place-items-center rounded-oai-md hover:bg-oai-bg-tertiary"
                        items={[{ label: 'Rename', onSelect: () => startRename(row.id) }]} />
                    </div>}
                </div>
              })}
            </nav>
            <div mix={sidebarSpacerStyle} />
            <nav data-sidebar-nav="" data-collapsed={String(authenticated)}
              mix={sidebarFooterNavStyle} aria-label="Account">
              <SidebarNavItem href={routes.login.index.href()} icon="Settings" label={SHELL_COPY.login} />
            </nav>
            <SidebarCta collapsed={compact || authenticated} />
            <div data-collapsed={String(!authenticated)} mix={accountWrapStyle}>
              <form method="post" action={routes.logout.href()} hidden mix={ref(node => { signOutForm = node })} />
              <Menu id="sidebar-account" label={'Account menu for ' + displayName} placement={compact ? 'end-bottom' : 'above'}
                panelClassName={mobile ? 'w-[min(280px,calc(100vw-16px))]' : compact ? 'w-[min(280px,calc(100vw-8px))]' : 'w-[min(280px,calc(var(--sidebar-w)-16px))]'}
                onOpen={trigger => { accountTrigger = trigger }}
                triggerClassName="relative flex min-h-9 w-full items-center gap-oai-4 rounded-oai-full px-oai-4 text-oai-web-body-sm hover:bg-oai-bg-tertiary aria-expanded:bg-oai-bg-secondary"
                triggerContent={<>{accountAvatar(userName, userEmail, userProfileImageUrl)}
                  <span data-sidebar-label="" className="min-w-0 truncate">{displayName}</span></>}
                headerContent={<>{accountAvatar(userName, userEmail, userProfileImageUrl)}<span>{displayName}</span></>}
                items={[
                  { label: SHELL_COPY.profile, href: routes.profile.edit.href(), icon: <Icon name="User" size={20} /> },
                  { label: SHELL_COPY.settings, icon: <Icon name="Settings" size={20} />, onSelect: () => { settingsOpener = accountTrigger; handle.update() } },
                  { label: SHELL_COPY.help, icon: <Icon name="CircleQuestion" size={20} />, chevron: true, separatorBefore: true, onSelect: () => { helpOpener = accountTrigger; handle.update() } },
                  { label: SHELL_COPY.logOut, icon: <Icon name="Logout" size={20} />, onSelect: () => signOutForm?.requestSubmit() },
                ]} />
            </div>
          </aside>
          <SidebarResize pref={pref} commit={commit} />
        </div>
        {searchOpener && authenticated ? <ConversationSearchModal conversations={conversations}
          opener={searchOpener} onClose={() => { searchOpener = null; handle.update() }} /> : null}
        {settingsOpener && authenticated ? <SettingsModal userRole={props.userRole === 'admin' ? 'admin' : 'user'}
          userName={userName} userEmail={userEmail} opener={settingsOpener}
          onClose={() => { settingsOpener = null; handle.update() }} /> : null}
        {helpOpener && authenticated ? <Dialog id="keyboard-shortcuts" title="Keyboard shortcuts" opener={helpOpener}
          onClose={() => { helpOpener = null; handle.update() }}>
          <ul className="grid gap-oai-4 text-oai-web-body-sm">
            <li>Enter — send message</li><li>Shift+Enter — new line</li><li>Esc — close dialogs and menus</li>
            <li>Sidebar resize: ←/→ by 16px; Shift+←/→ by 64px; Home/End to minimum/maximum; Enter to collapse/expand</li>
          </ul>
        </Dialog> : null}
      </>
    }
  })

function observeRecentScroll(node: HTMLElement, signal: AbortSignal) {
  if (typeof ResizeObserver === 'undefined') return
  let frame = 0
  const schedule = () => {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      const { top, bottom } = scrollFade(node)
      node.toggleAttribute('data-fade-top', top)
      node.toggleAttribute('data-fade-bottom', bottom)
    })
  }
  const resize = new ResizeObserver(schedule)
  const observeChildren = () => {
    resize.disconnect()
    resize.observe(node)
    for (const child of node.children) resize.observe(child)
    schedule()
  }
  const mutations = new MutationObserver(observeChildren)
  mutations.observe(node, { childList: true })
  node.addEventListener('scroll', schedule, { passive: true, signal })
  signal.addEventListener('abort', () => {
    resize.disconnect()
    mutations.disconnect()
    cancelAnimationFrame(frame)
  }, { once: true })
  observeChildren()
}