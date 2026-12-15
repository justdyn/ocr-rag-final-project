import { html } from 'remix/html-template'

import { routes } from '../routes.ts'
import { homeSplash } from '../ui/home-splash.ts'
import { SHELL_COPY } from '../utils/chat-shell-copy.ts'

const ready = '<span hidden data-app-ready></span>'

function recovery(request: Request, status: number) {
  const copy = SHELL_COPY.pageLoad
  const message = status === 504 ? copy.timeout : status === 404 ? copy.notFound : copy.failed
  const content = status === 401 || status === 403
    ? html`<p>${copy.expired}</p><form action="${routes.logout.href()}" method="post"><button>${copy.signIn}</button></form>`
    : html`<p>${message}</p><a href="${request.url}" data-rmx-document>${copy.retry}</a>`
  return `<main data-app-ready class="mx-auto max-w-prose p-6 text-oai-text-primary" role="alert">${content}</main>`
}

function lateOutcome(request: Request, response: Response) {
  const location = response.headers.get('Location')
  if (response.status >= 300 && response.status < 400 && location) {
    const destination = new URL(location, request.url)
    if (destination.protocol === 'http:' || destination.protocol === 'https:') {
      const target = JSON.stringify(destination.href).replaceAll('<', '\\u003c')
      return `<script>location.replace(${target})</script>` +
        html`<noscript><meta http-equiv="refresh" content="0;url=${destination.href}"></noscript>`
    }
  }
  return recovery(request, response.status)
}

export async function streamHome(
  request: Request,
  renderPage: (signal: AbortSignal) => Promise<Response>,
  { delayMs = 250, totalMs = 15000 } = {},
) {
  const destination = request.headers.get('Sec-Fetch-Dest')
  const fullDocument = !request.headers.has('X-Remix-Frame') && (!destination || destination === 'document')
  const disconnect = new AbortController()
  const deadline = new AbortController()
  const signal = AbortSignal.any([request.signal, disconnect.signal, deadline.signal])
  const budget = setTimeout(() => deadline.abort(new DOMException('Page deadline expired', 'TimeoutError')), totalMs)
  const stop = () => clearTimeout(budget)
  const aborted = new Promise<never>((_, reject) => {
    if (signal.aborted) reject(signal.reason)
    else signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
  let initialReader: ReadableStreamDefaultReader<Uint8Array> | undefined
  const pending = Promise.race([aborted, Promise.resolve().then(async () => {
    signal.throwIfAborted()
    const response = await renderPage(signal)
    if (signal.aborted) {
      void response.body?.cancel().catch(() => {})
      signal.throwIfAborted()
    }
    if (!fullDocument || !response.ok || !response.body ||
        !response.headers.get('Content-Type')?.includes('text/html')) return response

    // A renderer can return headers before its first HTML chunk is available.
    const original = initialReader = response.body.getReader()
    const first = await Promise.race([original.read(), aborted])
    return new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        if (first.done) controller.close()
        else controller.enqueue(first.value)
      },
      async pull(controller) {
        const chunk = await original.read()
        if (chunk.done) controller.close()
        else controller.enqueue(chunk.value)
      },
      cancel: reason => original.cancel(reason),
    }), response)
  })]).catch(error => {
    if (signal.aborted) void initialReader?.cancel().catch(() => {})
    if (deadline.signal.aborted) {
      return new Response(recovery(request, 504), {
        status: 504, headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
    }
    if (error instanceof Response) return error
    throw error
  })

  let threshold: ReturnType<typeof setTimeout> | undefined
  try {
    const early = fullDocument
      ? await Promise.race([pending, new Promise<null>(resolve => {
        threshold = setTimeout(() => resolve(null), delayMs)
      })])
      : await pending
    if (early) {
      stop()
      if (early.status === 401 || early.status === 403) return early.body ? early :
        new Response(recovery(request, early.status), { status: early.status, headers: { 'Content-Type': 'text/html; charset=utf-8' } })
      return early
    }
  } catch (error) {
    stop()
    throw error
  } finally {
    clearTimeout(threshold)
  }

  const encoder = new TextEncoder()
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  let response: Response | undefined
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(homeSplash()))
    },
    async pull(controller) {
      try {
        if (!response) {
          response = await pending
          if (!response.ok || !response.body) {
            void response.body?.cancel().catch(() => {})
            controller.enqueue(encoder.encode(lateOutcome(request, response)))
            controller.close()
            stop()
            return
          }
          reader = response.body.getReader()
        }
        const chunk = await Promise.race([reader!.read(), aborted])
        if (!chunk.done) {
          controller.enqueue(chunk.value)
          return
        }
        controller.enqueue(encoder.encode(ready))
      } catch {
        void reader?.cancel().catch(() => {})
        if (disconnect.signal.aborted) return
        if (!request.signal.aborted) {
          controller.enqueue(encoder.encode(recovery(request, deadline.signal.aborted ? 504 : 500)))
        }
      }
      controller.close()
      stop()
    },
    cancel(reason) {
      stop()
      disconnect.abort(reason)
      return reader ? reader.cancel(reason) : initialReader?.cancel(reason)
    },
  })
  return new Response(body, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' },
  })
}
