import { on, ref, type Handle, type RemixNode } from 'remix/component'
import { focusRing, IconButton } from './button.tsx'
import { placeOverlay, reveal } from './overlay.ts'

export function Tooltip(handle: Handle<{ id: string; label: string; description: string; href?: string; download?: string; variant?: 'ghost' | 'outline'; side?: 'above' | 'end'; current?: boolean; icon?: RemixNode; onClick?: (event: MouseEvent) => void }>) {
  let trigger: HTMLElement
  let panel: HTMLSpanElement
  let timer: ReturnType<typeof setTimeout>
  let motion: AbortController | undefined
  let hovered = false
  let focused = false
  let tabbing = false

  function hide() {
    clearTimeout(timer)
    motion?.abort()
    if (typeof panel?.hidePopover === 'function' && panel.matches(':popover-open')) panel.hidePopover()
  }

  function show() {
    clearTimeout(timer)
    if (typeof panel?.showPopover !== 'function' || panel.matches(':popover-open')) return
    timer = setTimeout(() => {
      panel.showPopover()
      placeOverlay(trigger, panel, handle.props.side ?? 'above')
      motion = new AbortController()
      reveal(panel, 'tooltip', motion.signal)
    }, 500)
  }

  function leave() {
    if (!hovered && !focused) {
      clearTimeout(timer)
      timer = setTimeout(hide, 120)
    }
  }

  return () => {
    let { id, label, description, href, download, variant, current, icon, onClick } = handle.props
    let triggerMix = [ref<HTMLElement>((node, signal) => {
          trigger = node
          node.ownerDocument.addEventListener('keydown', event => {
            tabbing = event.key === 'Tab'
            if (event.key === 'Escape') hide()
          }, { signal, capture: true })
          node.ownerDocument.addEventListener('pointerdown', () => { tabbing = false }, { signal, capture: true })
          signal.addEventListener('abort', hide, { once: true })
        }), // Not `:focus-visible`: browsers can match it on scripted focus too, such as a drawer opening.
        on<HTMLElement, 'focus'>('focus', () => { if (tabbing) { focused = true; show() } }),
        on<HTMLElement, 'blur'>('blur', () => { focused = false; leave() }),
        on<HTMLElement, 'pointerenter'>('pointerenter', event => { if (event.pointerType === 'mouse' && window.matchMedia('(hover: hover) and (pointer: fine)').matches) { hovered = true; show() } }),
        on<HTMLElement, 'pointerleave'>('pointerleave', () => { hovered = false; leave() })]
    return <>
      {href
        ? <a href={href} download={download} aria-label={label} aria-describedby={id} aria-current={current ? 'page' : undefined}
            className={`grid size-9 place-items-center hover:bg-oai-bg-tertiary aria-current:bg-oai-bg-secondary ${variant === 'outline' ? 'rounded-oai-full border border-oai-border' : 'rounded-oai-md'} ${focusRing}`}
            mix={[triggerMix, on('click', event => onClick?.(event))]}>{icon}</a>
        : icon
        ? <IconButton icon={icon} aria-label={label} aria-describedby={id} variant={variant ?? "ghost"} size={variant === "outline" ? "md" : "sm"}
            className={variant === 'outline' ? 'text-oai-icon-primary' : 'rounded-oai-md! text-oai-icon-tertiary forced-colors:text-[ButtonText]'} onClick={onClick} mix={triggerMix} />
        : <button type="button" aria-describedby={id}
            className={`min-h-9 rounded-oai-full border border-oai-border px-oai-8 text-oai-web-body-sm ${focusRing}`}
            mix={triggerMix}>{label}</button>}
      <span id={id} role="tooltip" popover="manual"
        className="fixed inset-auto m-0 max-w-[min(20rem,calc(100vw-8px))] rounded-oai-md bg-oai-black-primary px-oai-4 py-oai-2 text-oai-web-body-sm text-white shadow-oai-01"
        mix={[ref(node => { panel = node }), on<HTMLSpanElement, 'pointerenter'>('pointerenter', () => { hovered = true; clearTimeout(timer) }),
          on<HTMLSpanElement, 'pointerleave'>('pointerleave', () => { hovered = false; leave() })]}>{description}</span>
    </>
  }
}
