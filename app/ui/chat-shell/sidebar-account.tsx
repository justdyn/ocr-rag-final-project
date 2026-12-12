import type { RemixNode } from 'remix/component'
import { routes } from '../../routes.ts'
import { userInitials } from '../../utils/user-initials.ts'
import { accountAvatarStyle } from '../styles/chat-shell/sidebar-styles.ts'

export function accountDisplayName(name: string, email: string): string {
  return name.trim() || email.trim() || 'Account'
}

export function accountInitials(name: string, email: string): string {
  return userInitials({ name, email }) || '?'
}

export function accountAvatar(
  name: string,
  email: string,
  profileImageUrl?: string | null,
): RemixNode {
  return profileImageUrl ? (
    <img
      src={routes.profile.avatar.href()}
      alt=""
      aria-hidden="true"
      mix={accountAvatarStyle}
    />
  ) : (
    <span mix={accountAvatarStyle} aria-hidden="true">
      {accountInitials(name, email)}
    </span>
  )
}
