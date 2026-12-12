/**
 * Shell top bar — guest login/signup, or model/title control.
 * Mobile: sidebar-open toggle + title share one flex row (no FAB collision).
 */
import { animate } from 'framer-motion/dom'
import { navigate, type Handle } from 'remix/component'

import { routes } from '../../routes.ts'
import { SHELL_COPY } from '../../utils/chat-shell-copy.ts'
import { prefersReducedMotion } from '../../utils/motion.ts'
import { dispatchSidebarOpen } from '../../utils/chat-shell-sidebar.ts'
import {
  headerActionsStyle,
  headerLeadingStyle,
  headerSidebarOpenStyle,
  headerTrailingPillStyle,
  mainHeaderStyle,
  modelNameStyle,
  modelSelectorStyle,
  primaryPillStyle,
  secondaryPillStyle,
} from '../styles/chat-shell/main-styles.ts'
import { Icon, type IconName } from '../icons.tsx'
import { IconButton, IconLink } from '../primitives/button.tsx'

export type ShellMainHeaderProps = {
  authenticated?: boolean
  title?: string | null
  glassChrome?: boolean
  hideTitle?: boolean
  /** Serializable trailing action (clientEntry-safe). Profile Edit, etc. */
  trailingActionHref?: string | null
  trailingActionLabel?: string | null
  trailingActionIcon?: IconName | null
}

export function ShellMainHeader(handle: Handle<ShellMainHeaderProps>) {
  let closing = false
  return () => {
    let {
      authenticated = false,
      title: pageTitle = null,
      glassChrome = false,
      hideTitle = false,
      trailingActionHref = null,
      trailingActionLabel = null,
      trailingActionIcon = null,
    } = handle.props
    let title = (authenticated && pageTitle?.trim()) || SHELL_COPY.modelName
    let glass = glassChrome ? 'true' as const : undefined
    let trailingHref = trailingActionHref?.trim() || ''
    let trailingLabel = trailingActionLabel?.trim() || ''
    let trailingIcon = trailingActionIcon
    let showTrailing =
      authenticated && trailingHref.length > 0 && trailingLabel.length > 0

    return (
      <header mix={mainHeaderStyle} data-glass={glass}>
        <div mix={headerLeadingStyle}>
          <IconButton
            variant="ghost"
            aria-label="Open sidebar"
            data-glass={glass}
            mix={headerSidebarOpenStyle}
            onClick={dispatchSidebarOpen}
            icon={<Icon name="Sidebar" size={24} />}
          />
          <span hidden={hideTitle} mix={modelSelectorStyle} aria-label="Page title" title={hideTitle ? undefined : title} data-glass={glass}>
            <span mix={modelNameStyle}>{hideTitle ? null : title}</span>
          </span>
        </div>
        {!authenticated ? (
          <div mix={headerActionsStyle}>
            <a href={routes.login.index.href()} mix={primaryPillStyle}>
              {SHELL_COPY.login}
            </a>
            <a href={routes.register.index.href()} mix={secondaryPillStyle}>
              {SHELL_COPY.signUp}
            </a>
          </div>
        ) : showTrailing ? (
          <div mix={headerActionsStyle}>
            {trailingIcon ? <IconLink href={trailingHref} label={trailingLabel}
              icon={<Icon name={trailingIcon} size={18} />}
              onClick={trailingIcon === 'X' ? async (event) => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                event.preventDefault()
                if (closing) return
                closing = true
                const panel = (event.currentTarget as HTMLElement).closest('header')?.parentElement?.querySelector<HTMLElement>('[data-spj-review-panel]')
                try {
                  if (panel && !prefersReducedMotion()) {
                    try {
                      await animate(panel, { transform: 'translateY(36px)', opacity: 0 }, { duration: 0.18, ease: 'easeOut' })
                    } finally {
                      panel.style.removeProperty('transform')
                      panel.style.removeProperty('opacity')
                    }
                  }
                } finally {
                  if (!handle.signal.aborted) navigate(trailingHref)
                  closing = false
                }
              } : undefined} /> :
              <a href={trailingHref} mix={headerTrailingPillStyle}>{trailingLabel}</a>}
          </div>
        ) : null}
      </header>
    )
  }
}
