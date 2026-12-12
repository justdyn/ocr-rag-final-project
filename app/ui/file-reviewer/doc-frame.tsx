import { ref, unsafeHTML, type Handle } from 'remix/component'
export function DocFrame(handle: Handle<{ html: string; filename: string }>) {
  return () => {
  let { html, filename } = handle.props
  let srcdoc = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><meta charset="utf-8"><style>body{font:16px/1.6 system-ui,sans-serif;color:#0d0d0d;max-width:760px;margin:40px auto;padding:0 24px}img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:6px}</style></head><body>${html}</body></html>`
  return <iframe title={`Preview ${filename}`} sandbox="" mix={ref((node) => node?.setAttribute('csp', "default-src 'none'; img-src data:; style-src 'unsafe-inline'"))} srcdoc={unsafeHTML(srcdoc)} className="h-full w-full border-0 bg-oai-bg-primary" />
  }
}
