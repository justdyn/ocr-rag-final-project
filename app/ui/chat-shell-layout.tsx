/**
 * Unified ChatGPT-style app chrome — sidebar + main column (app/ui/, §2.1).
 */
import type { Handle, RemixNode } from 'remix/component'

import { SidebarPreference } from './chat-shell/sidebar-preference.tsx'
import { parseSidebarPref, SIDEBAR, type SidebarPref } from '../utils/sidebar-pref.ts'
import { shellStyle } from './styles/chat-shell/shell-styles.ts'
import { ChatSidebar, type ShellActiveNav } from './chat-sidebar.tsx'
import type { ConversationSummary } from '../utils/chat-types.ts'

export type ChatShellLayoutProps = {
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
  /** Main column — chat panel or Tensho content wrapper. */
  children?: RemixNode
}

export function ChatShellLayout(handle: Handle<ChatShellLayoutProps>) {
  return () => {
    let {
      sidebarPref = handle.context.get(SidebarPreference) ?? parseSidebarPref(),
      authenticated = false,
      activeNav = 'chat',
      activeKnowledgeId = null,
      activeConversationId = null,
      conversations = [],
      userName = '',
      userEmail = '',
      userRole = '',
      userProfileImageUrl = null,
      children,
    } = handle.props

    return (
      <div data-shell="" data-sidebar-collapsed={String(sidebarPref.collapsed)}
        style={{ "--sidebar-w": (sidebarPref.collapsed ? SIDEBAR.rail : sidebarPref.width) + "px" }} mix={shellStyle}>
        <ChatSidebar
          sidebarPref={sidebarPref}
          authenticated={authenticated}
          activeNav={activeNav}
          activeKnowledgeId={activeKnowledgeId}
          activeConversationId={activeConversationId}
          conversations={conversations}
          userName={userName}
          userEmail={userEmail}
          userRole={userRole}
          userProfileImageUrl={userProfileImageUrl}
        />
        {children}
      </div>
    )
  }
}
