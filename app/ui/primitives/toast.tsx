import { on, ref, type Handle } from 'remix/component'
import { PrimitiveIcon } from '../icons.tsx'
import { Button, IconButton } from './button.tsx'
import { reveal } from './overlay.ts'

export type ToastItem = {
  id: string
  title: string
  duration?: number
  action?: { label: string; run: () => void }
}
type ItemProps = { item: ToastItem; dismiss: (id: string) => void }
function Toast(handle: Handle<ItemProps>) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let remaining = handle.props.item.duration ?? 5000
  let deadline = 0
  let hovering = false
  let focused = false
  function pause() {
    if (timer === undefined) return
    clearTimeout(timer)
    timer = undefined
    remaining = Math.max(0, deadline - performance.now())
  }
  function resume() {
    if (hovering || focused || timer !== undefined || handle.props.item.action) return
    deadline = performance.now() + remaining
    timer = setTimeout(() => handle.props.dismiss(handle.props.item.id), remaining)
  }
  return () => {
    let { item, dismiss } = handle.props
    return <div className="flex items-center gap-oai-4 rounded-oai-xl border border-oai-border bg-oai-bg-primary p-oai-4 text-oai-text-primary shadow-oai-01"
      mix={[ref((node, signal) => {
        reveal(node, 'toast', signal)
        resume()
        signal.addEventListener('abort', pause, { once: true })
      }), on('pointerenter', event => { if (event.pointerType === 'mouse') { hovering = true; pause() } }),
      on('pointerleave', () => { hovering = false; resume() }),
      on('focusin', () => { focused = true; pause() }),
      on('focusout', event => {
        if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
        focused = false
        resume()
      })]}>
      <p className="min-w-0 flex-1 text-oai-web-body-sm">{item.title}</p>
      {item.action ? <Button size="sm" variant="ghost" onClick={() => { item.action?.run(); dismiss(item.id) }}>{item.action.label}</Button> : null}
      <IconButton size="sm" variant="ghost" icon={<PrimitiveIcon name="X" />} aria-label={`Dismiss ${item.title}`} onClick={() => dismiss(item.id)} />
    </div>
  }
}

export function ToastStack(handle: Handle<{ items: readonly ToastItem[]; onDismiss: (id: string) => void }>) {
  return () => <div className="grid w-full max-w-sm gap-oai-4" role="region" aria-label="Notifications" aria-live="polite" aria-relevant="additions text">
    {handle.props.items.slice(-3).map(item => <Toast key={item.id} item={item} dismiss={handle.props.onDismiss} />)}
  </div>
}
