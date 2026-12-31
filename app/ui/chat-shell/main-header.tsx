/**
 * Shell top bar — guest login/signup, or model/title control.
 * Mobile: sidebar-open toggle + title share one flex row (no FAB collision).
 */
import { animate } from 'framer-motion/dom'
import { navigate, ref, type Handle } from 'remix/component'

import { routes } from '../../routes.ts'
import { SHELL_COPY } from '../../utils/chat-shell-copy.ts'
import { prefersReducedMotion, pressFeedback, runSprings, springTiming } from '../../utils/motion.ts'
import { dispatchSidebarOpen } from '../../utils/chat-shell-sidebar.ts'
import {
  headerActionsStyle,
  headerCapStyle,
  headerLeadingStyle,
  headerSidebarOpenStyle,
  headerTitlePreviousStyle,
  headerTrailingGlassStyle,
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

const TITLE_SPRING = springTiming({ stiffness: 380, damping: 39 })

export function ShellMainHeader(handle: Handle<ShellMainHeaderProps>) {
  let closing = false
  let surface: HTMLElement | undefined
  let cap: HTMLElement | undefined
  let name: HTMLElement | undefined
  let previous: HTMLElement | undefined
  let shown: string | null | undefined
  let rest = 0
  let frame: number | undefined
  let stop = () => {}
  handle.signal.addEventListener('abort', () => {
    if (frame !== undefined) cancelAnimationFrame(frame)
    stop()
  }, { once: true })

  /** Remembers the resting width, so a title change has nothing to measure while it renders. */
  function watchWidth(node: HTMLElement, signal: AbortSignal) {
    surface = node
    let capsule = node.parentElement
    if (!capsule || typeof ResizeObserver === 'undefined') return
    let resize = new ResizeObserver(() => { rest = capsule.offsetWidth })
    resize.observe(capsule)
    signal.addEventListener('abort', () => resize.disconnect(), { once: true })
  }

  /** Measures in the next frame, before it paints and before the observer sees the new width. */
  function queueMorph(before: string) {
    if (frame !== undefined || !rest || prefersReducedMotion()) return
    frame = requestAnimationFrame(() => {
      frame = undefined
      morphTitle(before)
    })
  }

  function morphTitle(before: string) {
    let settled = surface?.parentElement?.offsetWidth
    if (!surface || !cap || !name || !previous || !settled) return
    // A morph interrupted midway starts from the width on screen.
    let clipped = surface.style.width ? /^inset\(\S+ ([\d.]+)px/.exec(getComputedStyle(surface).clipPath) : null
    let width = clipped ? parseFloat(surface.style.width) - Number(clipped[1]) : rest
    stop()
    let glass = surface
    let rim = cap
    let ghost = previous
    ghost.textContent = before
    let texts: Parameters<typeof runSprings>[0] = [
      [name, { opacity: [0, 1], transform: ['translateY(2px)', 'translateY(0px)'] }],
      [ghost, { opacity: [1, 0], transform: ['translateY(0px)', 'translateY(-2px)'] }],
    ]
    if (Math.abs(width - settled) < 1) {
      stop = runSprings(texts, TITLE_SPRING, () => { ghost.textContent = '' })
      return
    }
    // Clip, not scaleX (stretches the round ends) or an animated width (layout every frame).
    let full = Math.max(width, settled)
    glass.style.width = `${full}px`
    rim.style.opacity = '1'
    let clip = (to: number) => `inset(0px ${full - to}px 0px 0px round 22px)`
    let edge = (to: number) => `translateX(${to - full}px)`
    stop = runSprings([
      [glass, { clipPath: [clip(width), clip(settled)] }],
      [rim, { transform: [edge(width), edge(settled)] }],
      ...texts,
    ], TITLE_SPRING, () => {
      glass.style.removeProperty('width')
      rim.style.removeProperty('opacity')
      ghost.textContent = ''
    })
  }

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
    let trailingSurface = <span aria-hidden="true" data-glass-surface="" className="oai-glass" />
    let next = hideTitle ? null : title
    if (surface && shown !== undefined && shown !== next) {
      let before = shown ?? ''
      handle.queueTask(() => queueMorph(before))
    }
    shown = next

    return (
      <header mix={mainHeaderStyle} data-glass={glass}>
        <div mix={headerLeadingStyle} data-glass={glass}>
          {glass ? <span aria-hidden="true" data-glass-surface="" className="oai-glass"
            mix={ref(watchWidth)}>
            <span data-title-prev="" mix={[modelNameStyle, headerTitlePreviousStyle, ref((node: HTMLElement) => { previous = node })]} />
            <span mix={[headerCapStyle, ref((node: HTMLElement) => { cap = node })]} />
          </span> : null}
          <IconButton
            variant="ghost"
            aria-label="Open sidebar"
            data-glass={glass}
            mix={[headerSidebarOpenStyle, pressFeedback()]}
            onClick={dispatchSidebarOpen}
            icon={<Icon name="Sidebar" size={24} />}
          />
          <span hidden={hideTitle} mix={modelSelectorStyle} aria-label="Page title" title={hideTitle ? undefined : title} data-glass={glass}>
            <span mix={[modelNameStyle, ref((node: HTMLElement) => { name = node })]}>{next}</span>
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
              icon={<>{trailingSurface}<Icon name={trailingIcon} size={18} /></>}
              variant="ghost"
              data-glass="true"
              mix={[headerTrailingGlassStyle, pressFeedback()]}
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
              <a href={trailingHref} data-glass="true"
                mix={[headerTrailingPillStyle, headerTrailingGlassStyle, pressFeedback()]}>{trailingSurface}{trailingLabel}</a>}
          </div>
        ) : null}
      </header>
    )
  }
}
