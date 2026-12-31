import { on, ref, type Handle, type RemixNode } from 'remix/component'
import { menuMotionRef, prefersReducedMotion } from '../../utils/motion.ts'
import { PrimitiveIcon } from '../icons.tsx'
import { focusRing } from './button.tsx'
import { placeOverlay } from './overlay.ts'

type Action = { label: string; disabled?: boolean; onSelect?: () => void; checked?: boolean; href?: string; download?: string; newTab?: boolean; icon?: RemixNode; chevron?: boolean; separatorBefore?: boolean; destructive?: boolean }
export type MenuItem = Action & { children?: readonly Action[] }
type Props = { id: string; label: string; items: readonly MenuItem[]; triggerContent?: RemixNode; triggerClassName?: string; panelClassName?: string; headerContent?: RemixNode; placement?: 'above' | 'below' | 'end' | 'end-bottom'; onOpen?: (trigger: HTMLButtonElement) => void }
const panelStyle = 'fixed inset-auto m-0 max-h-[calc(100dvh-8px)] min-w-36 max-w-[calc(100vw-8px)] overflow-auto overscroll-contain rounded-oai-xl border border-oai-border bg-oai-bg-elevated p-oai-3 text-oai-text-primary shadow-oai-02'
const itemStyle = `flex min-h-9 w-full items-center justify-between gap-oai-3 rounded-oai-sm ps-2.5 pe-oai-4 text-start text-oai-web-footnote hover:bg-oai-bg-elevated-secondary focus:bg-oai-bg-elevated-secondary data-destructive:text-oai-label-danger disabled:opacity-50 ${focusRing}`
const dividerStyle = 'my-oai-3 border-0 border-t border-oai-border'
const MENU_OPEN_EASE = 'easeIn'
const MENU_CLOSE_EASE = 'easeOut'

export function Menu(handle: Handle<Props>) {
  let trigger: HTMLButtonElement
  let root: HTMLDivElement
  let sub: HTMLDivElement
  let parent: HTMLButtonElement | null = null
  let activeSub: readonly Action[] | null = null
  let prefix = ''
  let typedAt = 0
  let motion: ReturnType<typeof menuMotionRef.current> | undefined
  let closing = false

  function clearMotion() {
    motion?.cancel()
    motion = undefined
    for (let name of ['opacity', 'transform', 'transform-origin']) root.style.removeProperty(name)
  }

  function animateTo(opacity: number, transform: string, duration: string, ease: 'easeIn' | 'easeOut', onFinish: () => void) {
    // stop() leaves the current values inline, so a reversal continues from them.
    motion?.stop()
    if (prefersReducedMotion()) return onFinish()
    let ms = Number.parseFloat(getComputedStyle(root).getPropertyValue(duration))
    motion = menuMotionRef.current(root, { opacity, transform }, { duration: ms / 1000, ease })
    void motion.then(onFinish)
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
    if (closing || !root.matches(':popover-open')) return
    closing = true
    root.inert = true
    trigger.setAttribute('aria-expanded', 'false')
    root.dataset.open = 'false'
    animateTo(0, 'scale(0.96)', '--duration-oai-menu', MENU_CLOSE_EASE, () => {
      root.hidePopover()
      clearMotion()
      root.inert = false
      closing = false
      if (restoreFocus) trigger.focus()
    })
  }

  function open(edge: 'first' | 'last' = 'first') {
    handle.props.onOpen?.(trigger)
    closing = false
    if (!root.matches(':popover-open')) {
      root.showPopover()
      // Place before scaling: placeOverlay measures the panel's full-size box.
      root.style.transformOrigin = placeOverlay(trigger, root, handle.props.placement ?? 'below')
      root.style.opacity = '0'
      root.style.transform = 'scale(0.96)'
    }
    root.inert = false
    root.dataset.open = 'true'
    trigger.setAttribute('aria-expanded', 'true')
    animateTo(1, 'none', '--duration-oai-menu-open', MENU_OPEN_EASE, clearMotion)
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
      let content = <>{item.icon ? <span className="grid size-4.5 shrink-0 place-items-center">{item.icon}</span> : null}<span className="min-w-0 flex-1">{item.label}</span>{item.chevron ? <PrimitiveIcon name="ChevronRight" size={16} /> : null}</>
      if (item.href) return <a key={item.label} href={item.href} download={item.download} target={item.newTab ? "_blank" : undefined} rel={item.newTab ? "noopener" : undefined} role="menuitem" tabIndex={-1}
        aria-label={item.label} data-destructive={item.destructive ? 'true' : undefined} className={itemStyle} mix={on('click', () => close(false))}>{content}</a>
      let expanded = parent?.getAttribute('aria-label') === item.label
      return <button key={item.label} type="button" tabIndex={-1}
        role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
        aria-label={item.label} aria-checked={item.checked}
        aria-haspopup={item.children ? 'menu' : undefined}
        aria-controls={item.children && expanded ? `${id}-submenu` : undefined}
        aria-expanded={item.children ? expanded : undefined} disabled={item.disabled} data-destructive={item.destructive ? 'true' : undefined} className={itemStyle}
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
      <div id={id} role="menu" aria-labelledby={`${id}-trigger`} data-open="false" popover="manual" className={`${panelStyle} ${panelClassName ?? ''}`}
        mix={[ref((node, signal) => {
          root = node
          signal.addEventListener('abort', clearMotion, { once: true })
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
            clearMotion()
            root.inert = false
          }
        }), on('keydown', event => keydown(event, root))]}>
        {headerContent ? <div className="flex min-h-9 items-center gap-oai-4 ps-2.5 pe-oai-4 py-oai-2 text-oai-web-body-sm font-semibold">{headerContent}</div> : null}
        {headerContent ? <hr className={dividerStyle} /> : null}
        {options.flatMap(item => [
          item.separatorBefore ? <hr key={`${item.label}-divider`} className={dividerStyle} /> : null,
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
