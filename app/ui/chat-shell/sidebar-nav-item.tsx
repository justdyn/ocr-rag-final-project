import { navigate, on, type Handle } from 'remix/component'

import {
  sidebarItemActiveStyle,
  sidebarItemLabelStyle,
  sidebarItemStyle,
} from '../styles/chat-shell/sidebar-styles.ts'
import { dispatchNewChat } from '../../utils/new-chat.ts'
import { Icon, type IconName } from '../icons.tsx'

export interface ShellNavItem {
  href: string
  icon: IconName
  label: string
  active?: boolean
  /** Intercept same-path clicks so setup-scope chat state can reset. */
  resetChatOnSamePath?: boolean
}

export function SidebarNavItem(handle: Handle<ShellNavItem>) {
  return () => {
    let { href, icon, label, active = false, resetChatOnSamePath = false } = handle.props

    return (
      <a
        href={href}
        data-sidebar-item=""
        aria-label={label}
        title={label}
        mix={[
          sidebarItemStyle,
          active ? sidebarItemActiveStyle : undefined,
          resetChatOnSamePath
            ? on('click', (event) => {
                if (typeof window === 'undefined') return
                // New Chat always soft-navs to `/` (empty landing), even if already there.
                // to `/` so clientEntry props clear (setup-scope alone is not enough).
                event.preventDefault()
                dispatchNewChat()
                void navigate(href)
              })
            : undefined,
        ]}
      >
        <Icon name={icon} size={18} />
        <span data-sidebar-label="" mix={sidebarItemLabelStyle}>
          {label}
        </span>
      </a>
    )
  }
}
