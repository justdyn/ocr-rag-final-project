import type { Handle, RemixNode } from 'remix/component'
import type { SidebarPref } from '../../utils/sidebar-pref.ts'

export function SidebarPreference(handle: Handle<{ value: SidebarPref; children: RemixNode }, SidebarPref>) {
  handle.context.set(handle.props.value)
  return () => handle.props.children
}
