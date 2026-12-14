/**
 * Image body for the shared file reviewer (same shell as xlsx/docx/pdf).
 * Fit + zoom math lives in utils/image-view.ts; this only measures the box,
 * tracks load/error, and renders a centered rounded image on the reviewer canvas.
 */
import { on, ref, type Handle } from 'remix/component'

import { fitImageSize, IMAGE_PAD } from '../../utils/image-view.ts'
import { Alert } from '../primitives/alert.tsx'
import { Button } from '../primitives/button.tsx'

export type ImageViewerProps = { src: string; filename: string; zoom: number }

export function ImageViewer(handle: Handle<ImageViewerProps>) {
  let natural: { width: number; height: number } | null = null
  let box = { width: 0, height: 0 }
  let loaded = false
  let failed = false
  let attempt = 0
  let boxEl: HTMLElement | null = null
  let imgEl: HTMLImageElement | null = null
  let observer: ResizeObserver | undefined
  handle.signal.addEventListener('abort', () => observer?.disconnect(), { once: true })

  function measure(node: HTMLElement) {
    // offsetWidth/Height are border-box: scrollbars appearing at high zoom do not change them.
    let next = { width: node.offsetWidth, height: node.offsetHeight }
    if (next.width === box.width && next.height === box.height) return
    box = next
    handle.update()
  }

  return () => {
    let { src, filename, zoom } = handle.props
    let size = natural ? fitImageSize(box, natural, zoom) : null
    // Sizes are applied imperatively after render (repo has no `style` prop precedent).
    handle.queueTask(() => {
      if (!imgEl) return
      imgEl.style.width = size ? `${size.width}px` : ''
      imgEl.style.height = size ? `${size.height}px` : ''
      imgEl.style.maxWidth = size ? 'none' : '100%'
      imgEl.style.maxHeight = size ? 'none' : '100%'
    })
    let url = attempt > 0 ? `${src}${src.includes('?') ? '&' : '?'}retry=${attempt}` : src
    return <div data-reviewer-image="" role="group" aria-label={`Image ${filename}`}
      data-lenis-prevent=""
      className="absolute inset-0 flex overflow-auto overscroll-contain bg-oai-bg-elevated-secondary"
      mix={ref((node) => {
        if (!node || node === boxEl) return
        boxEl = node as HTMLElement
        boxEl.style.padding = `${IMAGE_PAD}px`
        observer?.disconnect()
        handle.queueTask(() => { if (boxEl) measure(boxEl) })
        if (typeof ResizeObserver === 'undefined') return
        observer = new ResizeObserver(() => { if (boxEl) measure(boxEl) })
        observer.observe(boxEl)
      })}>
      {failed ? <div className="m-auto w-full max-w-md"><Alert tone="error" title="Could not load this image."
        action={<Button variant="outline" onClick={() => { failed = false; loaded = false; attempt += 1; handle.update() }}>Retry</Button>} /></div> : <>
        <img src={url} alt="Image preview" aria-label={filename} data-reviewer-image-el=""
          data-loaded={loaded ? '' : undefined}
          className="m-auto block shrink-0 rounded-oai-2xl object-contain opacity-0 data-[loaded]:opacity-100"
          mix={[
            ref((node) => { imgEl = node as HTMLImageElement | null }),
            on<HTMLImageElement, 'load'>('load', (event) => {
              let img = event.currentTarget
              natural = { width: img.naturalWidth, height: img.naturalHeight }
              loaded = true
              handle.update()
            }),
            on<HTMLImageElement, 'error'>('error', () => { failed = true; handle.update() }),
          ]} />
        {loaded ? null : <div role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="sr-only">Loading image…</span>
          <div className="h-1/2 w-1/2 rounded-oai-md bg-oai-bg-tertiary" />
        </div>}
      </>}
    </div>
  }
}
