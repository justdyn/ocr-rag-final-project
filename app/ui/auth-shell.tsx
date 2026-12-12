import type { Handle, RemixNode } from 'remix/component'
import { Alert } from './primitives/alert.tsx'
import { TenshoSvg } from './tensho-svg.tsx'

export type AuthShellProps = {
  title: string
  subtitle: string
  children?: RemixNode
  footer?: RemixNode
  error?: string
}

export function AuthShell(handle: Handle<AuthShellProps>) {
  return () => {
    let { title, subtitle, children, footer, error } = handle.props

    return (
      <main data-auth-form="" className="flex min-h-dvh items-center justify-center bg-oai-bg-tertiary px-oai-8 py-oai-24">
        <div className="w-full max-w-md">
          <TenshoSvg respectReducedMotion className="mx-auto mb-oai-12 h-7 w-auto text-oai-text-primary" />
          <section className="rounded-oai-3xl border border-oai-border bg-oai-bg-primary p-oai-12 shadow-oai-01 sm:p-oai-16" aria-labelledby="auth-title">
            <header className="mb-oai-12 grid gap-oai-4 text-center">
              <h1 id="auth-title" className="text-oai-web-heading-2 text-oai-text-primary">{title}</h1>
              <p className="text-oai-web-body-sm text-oai-text-secondary">{subtitle}</p>
            </header>

            {error ? (
              <div className="mb-oai-8"><Alert tone="error" title={error} /></div>
            ) : null}

            {children}

            {footer ? <div className="mt-oai-12 text-center text-oai-web-body-sm text-oai-text-secondary">{footer}</div> : null}
          </section>
        </div>
      </main>
    )
  }
}
