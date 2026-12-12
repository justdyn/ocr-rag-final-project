import { navigate, on, type Handle } from 'remix/component'

import {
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

    function reset(event: MouseEvent) {
      if (!resetChatOnSamePath || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
      event.preventDefault()
      dispatchNewChat()
      void navigate(href)
    }
    return (
      <a
        href={href}
        data-sidebar-item=""
        aria-current={active ? 'page' : undefined}
        aria-label={label}
        title={label}
        mix={[
          sidebarItemStyle,
          on<HTMLAnchorElement, 'click'>('click', reset),
        ]}
      >
        <span className="grid shrink-0 place-items-center"><Icon name={icon} size={18} /></span>
        <span data-sidebar-label="" mix={sidebarItemLabelStyle}>
          {label}
        </span>
      </a>
    )
  }
}
