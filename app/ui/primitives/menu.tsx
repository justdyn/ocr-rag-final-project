import { on, ref, type Handle, type RemixNode } from 'remix/component'
import { prefersReducedMotion } from '../../utils/motion.ts'
import { PrimitiveIcon } from '../icons.tsx'
import { focusRing } from './button.tsx'
import { placeOverlay } from './overlay.ts'

type Action = { label: string; disabled?: boolean; onSelect?: () => void; checked?: boolean; href?: string; download?: string; newTab?: boolean; icon?: RemixNode; chevron?: boolean; separatorBefore?: boolean }
export type MenuItem = Action & { children?: readonly Action[] }
type Props = { id: string; label: string; items: readonly MenuItem[]; triggerContent?: RemixNode; triggerClassName?: string; panelClassName?: string; headerContent?: RemixNode; placement?: 'above' | 'below' | 'end' | 'end-bottom'; onOpen?: (trigger: HTMLButtonElement) => void }
const panelStyle = 'fixed inset-auto m-0 max-h-[calc(100dvh-8px)] min-w-36 max-w-[calc(100vw-8px)] overflow-auto overscroll-contain rounded-oai-xl border border-oai-border bg-oai-bg-primary p-oai-2 text-oai-text-primary shadow-oai-01 transition-[opacity,transform] duration-[var(--menu-duration,200ms)] ease-[var(--ease-out)] data-[open=false]:pointer-events-none data-[open=false]:translate-y-1.5 data-[open=false]:scale-[.98] data-[open=false]:opacity-0 motion-reduce:transition-none'
const itemStyle = `flex min-h-9 w-full items-center justify-between gap-oai-4 rounded-oai-md px-oai-4 text-start text-oai-web-body-sm hover:bg-oai-bg-tertiary focus:bg-oai-bg-tertiary disabled:opacity-50 ${focusRing}`

export function Menu(handle: Handle<Props>) {
  let trigger: HTMLButtonElement
  let root: HTMLDivElement
  let sub: HTMLDivElement
  let parent: HTMLButtonElement | null = null
  let activeSub: readonly Action[] | null = null
  let prefix = ''
  let typedAt = 0
  let closeTimer: ReturnType<typeof setTimeout> | undefined
  let closing = false

  function cancelMotion() {
    if (closeTimer) clearTimeout(closeTimer)
    closeTimer = undefined
    root?.style.removeProperty('--menu-duration')
  }

  function items(panel: HTMLElement) {
    return Array.from(panel.querySelectorAll<HTMLElement>(':scope > button[role^="menuitem"]:enabled, :scope > a[role="menuitem"]'))
  }

  function closeSub(restore = false) {
    if (sub.matches(':popover-open')) sub.hidePopover()
    if (restore) parent?.focus()
    parent = null
    activeSub = null
    handle.update()
  }

  function close(restoreFocus = true) {
    closeSub()
    if (!root.matches(':popover-open')) return
    closing = true
    root.inert = true
    trigger.setAttribute('aria-expanded', 'false')
    root.dataset.open = 'false'
    root.style.setProperty('--menu-duration', 'var(--motion-fast)')
    closeTimer = setTimeout(() => {
      root.hidePopover()
      root.inert = false
      root.style.removeProperty('--menu-duration')
      closing = false
      if (restoreFocus) trigger.focus()
    }, prefersReducedMotion() ? 0 : 120)
  }

  function open(edge: 'first' | 'last' = 'first') {
    handle.props.onOpen?.(trigger)
    cancelMotion()
    closing = false
    if (!root.matches(':popover-open')) {
      root.dataset.open = 'false'
      root.showPopover()
    }
    root.inert = false
    trigger.setAttribute('aria-expanded', 'true')
    placeOverlay(trigger, root, handle.props.placement ?? 'below')
    if (prefersReducedMotion()) root.dataset.open = 'true'
    else {
      root.style.setProperty('--menu-duration', 'var(--motion-base)')
      requestAnimationFrame(() => { if (root.matches(':popover-open') && !root.inert && !closeTimer) root.dataset.open = 'true' })
    }
    items(root).at(edge === 'first' ? 0 : -1)?.focus()
  }

  function openSub(button: HTMLButtonElement, options: readonly Action[], focus: boolean) {
    if (parent !== button) {
      parent = button
      activeSub = options
      handle.update()
    }
    handle.queueTask(() => {
      if (parent !== button || !root.matches(':popover-open')) return
      if (!sub.matches(':popover-open')) sub.showPopover()
      placeOverlay(button, sub, 'end')
      if (focus) items(sub)[0]?.focus()
    })
  }

  function keydown(event: KeyboardEvent, panel: HTMLElement) {
    let list = items(panel)
    let current = list.indexOf(event.target as HTMLButtonElement)
    let key = event.key
    let rtl = getComputedStyle(panel).direction === 'rtl'
    let forward = rtl ? 'ArrowLeft' : 'ArrowRight'
    let backward = rtl ? 'ArrowRight' : 'ArrowLeft'
    if (key === 'Escape' || (key === backward && panel === sub)) {
      event.preventDefault()
      event.stopPropagation()
      if (panel === sub) closeSub(true)
      else close()
      return
    }
    if (key === 'Tab') {
      close(false)
      return
    }
    if (key === forward && panel === root && list[current]?.hasAttribute('aria-haspopup')) {
      event.preventDefault()
      list[current].click()
      return
    }
    let target: HTMLElement | undefined
    if (key === 'Home') target = list[0]
    else if (key === 'End') target = list.at(-1)
    else if (key === 'ArrowDown') target = list[(current + 1) % list.length]
    else if (key === 'ArrowUp') target = list[(current < 0 ? list.length - 1 : (current - 1 + list.length) % list.length)]
    else if (key.length === 1 && key !== ' ' && !event.altKey && !event.ctrlKey && !event.metaKey) {
      let now = Date.now()
      let char = key.toLocaleLowerCase()
      prefix = now - typedAt > 500 || prefix === char ? char : prefix + char
      typedAt = now
      let wrapped = [...list.slice(current + 1), ...list.slice(0, current + 1)]
      let find = (text: string) => wrapped.find(item =>
        (item.getAttribute('aria-label') ?? '').toLocaleLowerCase().startsWith(text))
      target = find(prefix)
      if (!target && prefix !== char) {
        prefix = char
        target = find(prefix)
      }
    }
    if (target) {
      event.preventDefault()
      if (panel === root && parent && parent !== target) closeSub()
      target.focus()
    }
  }

  return () => {
    let { id, label, items: options, triggerContent, triggerClassName, panelClassName, headerContent } = handle.props
    function renderItem(item: MenuItem) {
      let content = <>{item.icon ? <span className="grid size-5 shrink-0 place-items-center">{item.icon}</span> : null}<span className="min-w-0 flex-1">{item.label}</span>{item.chevron ? <PrimitiveIcon name="ChevronRight" size={16} /> : null}</>
      if (item.href) return <a key={item.label} href={item.href} download={item.download} target={item.newTab ? "_blank" : undefined} rel={item.newTab ? "noopener" : undefined} role="menuitem" tabIndex={-1}
        aria-label={item.label} className={itemStyle} mix={on('click', () => close(false))}>{content}</a>
      let expanded = parent?.getAttribute('aria-label') === item.label
      return <button key={item.label} type="button" tabIndex={-1}
        role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
        aria-label={item.label} aria-checked={item.checked}
        aria-haspopup={item.children ? 'menu' : undefined}
        aria-controls={item.children && expanded ? `${id}-submenu` : undefined}
        aria-expanded={item.children ? expanded : undefined} disabled={item.disabled} className={itemStyle}
        mix={[on('click', event => {
          if (item.children) openSub(event.currentTarget, item.children, true)
          else {
            close(false)
            item.onSelect?.()
          }
        }), on('pointerenter', event => {
          if (event.pointerType !== 'mouse' || activeSub?.includes(item)) return
          if (item.children) openSub(event.currentTarget, item.children, false)
          else if (parent) closeSub()
        })]}>
        {content}
        {item.children ? <PrimitiveIcon name="ChevronRight" size={16} /> : item.checked ? <PrimitiveIcon name="Check" size={16} /> : null}
      </button>
    }
    return <>
      <button id={`${id}-trigger`} type="button" aria-label={label} aria-haspopup="menu" aria-controls={id} aria-expanded="false"
        className={`${triggerClassName ?? "inline-flex min-h-9 items-center gap-oai-4 rounded-oai-full border border-oai-border px-oai-8 text-oai-web-body-sm"} ${focusRing}`}
        mix={[ref(node => { trigger = node }), on('click', event => {
          if (root.matches(':popover-open') && !closing) close()
          else open('first')
        }), on('keydown', event => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
          event.preventDefault()
          open(event.key === 'ArrowDown' ? 'first' : 'last')
        })]}>{triggerContent ?? <>{label}<PrimitiveIcon name="ChevronDown" size={16} /></>}</button>
      <div id={id} role="menu" aria-labelledby={`${id}-trigger`} data-open="false" popover="manual" className={`${panelStyle} ${panelClassName ?? ''} ${handle.props.placement === 'end-bottom' ? 'origin-left' : 'origin-bottom-left'}`}
        mix={[ref((node, signal) => {
          root = node
          signal.addEventListener('abort', cancelMotion, { once: true })
          node.ownerDocument.addEventListener('pointerdown', event => {
            let target = event.target as Node
            if (root.matches(':popover-open') && !root.contains(target) && !trigger.contains(target)) close(false)
          }, { signal })
          node.ownerDocument.defaultView?.addEventListener('popstate', () => close(false), { signal })
        }), on('toggle', () => {
          let isOpen = root.matches(':popover-open')
          trigger.setAttribute('aria-expanded', String(isOpen))
          root.dataset.open = String(isOpen)
          if (!isOpen) {
            closing = false
            closeSub()
            cancelMotion()
            root.inert = false
          }
        }), on('transitionend', event => {
          if (event.target === root && root.dataset.open === 'true' && !root.inert) root.style.removeProperty('--menu-duration')
        }), on('keydown', event => keydown(event, root))]}>
        {headerContent ? <div className="flex min-h-9 items-center gap-oai-4 px-oai-4 py-oai-2 text-oai-web-body-sm font-semibold">{headerContent}</div> : null}
        {headerContent ? <hr className="my-oai-2 border-0 border-t border-oai-border" /> : null}
        {options.flatMap(item => [
          item.separatorBefore ? <hr key={`${item.label}-divider`} className="my-oai-2 border-0 border-t border-oai-border" /> : null,
          renderItem({ ...item, separatorBefore: false }),
        ])}
        <div id={`${id}-submenu`} role="menu" aria-label={parent?.getAttribute('aria-label') ?? 'Submenu'}
          popover="manual" className={panelStyle}
          mix={[ref(node => { sub = node }), on('keydown', event => {
            event.stopPropagation()
            keydown(event, sub)
          })]}>
          {activeSub?.map(renderItem)}
        </div>
      </div>
    </>
  }
}
