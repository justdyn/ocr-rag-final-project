import { on, ref, unsafeHTML, type Handle } from 'remix/component'
import { IMAGE_PAD } from '../../utils/image-view.ts'

const CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'"
// Canvas and paper only: every document style arrives inline from the server.
const PAPER = `html,body{margin:0;background:transparent}html{overscroll-behavior:contain}body{box-sizing:border-box;width:max-content;min-width:100%;padding:${IMAGE_PAD}px}`
  + 'section[data-page]{box-sizing:border-box;margin:0 auto 24px;background:#fff;border:1px solid #0000001a;box-shadow:0 4px 16px #0000000d}section[data-page]:last-child{margin-bottom:0}'
  + 'span{white-space:pre-wrap}table{border-collapse:collapse}'

export function DocFrame(handle: Handle<{ html: string; filename: string; zoom: number }>) {
  let frame: HTMLIFrameElement | undefined
  let source: string | undefined, srcdoc = unsafeHTML('')
  // A new srcdoc would reload the frame and lose its scroll position, so zoom is written to the live wrapper.
  let applyZoom = () => {
    let sheets = frame?.contentDocument?.querySelector<HTMLElement>('[data-zoom]')
    if (sheets) sheets.style.zoom = String(handle.props.zoom / 100)
  }
  return () => {
    let { html, filename, zoom } = handle.props
    if (html !== source) {
      source = html
      srcdoc = unsafeHTML(`<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${CSP}"><meta charset="utf-8"><style>${PAPER}</style></head><body><div data-zoom style="zoom:${zoom / 100}">${html}</div></body></html>`)
    } else handle.queueTask(applyZoom)
    // allow-same-origin only lets applyZoom reach the document. Without allow-scripts the frame still runs nothing.
    return <iframe title={`Preview ${filename}`} sandbox="allow-same-origin" srcdoc={srcdoc} className="h-full w-full border-0"
      mix={[ref((node) => { frame = node as HTMLIFrameElement; frame.setAttribute('csp', CSP) }), on('load', applyZoom)]} />
  }
}
