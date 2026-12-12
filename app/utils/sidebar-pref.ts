export const sidebarCookie = 'tensho_sidebar'
export const SIDEBAR = { min: 220, max: 420, def: 260, rail: 52, snap: 180, expand: 120 } as const
export const SPLIT_CONTENT_MIN = 456 + 480
export type SidebarPref = { width: number; collapsed: boolean }

export function clampSidebarWidth(width: number, max: number = SIDEBAR.max): number {
  return Math.min(max, Math.max(SIDEBAR.min, Math.round(width)))
}

export function parseSidebarPref(raw?: string): SidebarPref {
  const match = /^w=(\d{1,4});c=([01])$/.exec(raw ?? '')
  return match
    ? { width: clampSidebarWidth(Number(match[1])), collapsed: match[2] === '1' }
    : { width: SIDEBAR.def, collapsed: false }
}

export function readSidebarPref(cookieHeader: string | null): SidebarPref {
  const entry = cookieHeader?.split(';').map(value => value.trim()).find(value => value.startsWith(sidebarCookie + '='))
  try {
    return parseSidebarPref(entry && decodeURIComponent(entry.slice(sidebarCookie.length + 1)))
  } catch {
    return parseSidebarPref()
  }
}

export function serializeSidebarPref(pref: SidebarPref): string {
  return `w=${clampSidebarWidth(pref.width)};c=${Number(pref.collapsed)}`
}

export function sidebarLimit(shellWidth: number, split: boolean): number {
  const available = Math.floor(shellWidth) - SPLIT_CONTENT_MIN
  return split && available >= SIDEBAR.min ? Math.min(SIDEBAR.max, available) : SIDEBAR.max
}

export function sidebarDragPref(start: SidebarPref, proposed: number, limit: number): SidebarPref {
  if (start.collapsed) return { width: start.width, collapsed: proposed <= SIDEBAR.expand }
  if (proposed < SIDEBAR.snap) return { width: start.width, collapsed: true }
  return { width: clampSidebarWidth(proposed, limit), collapsed: false }
}
