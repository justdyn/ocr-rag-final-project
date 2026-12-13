import type { Handle, RemixNode } from 'remix/component'
import { focusOutline } from './primitives/button.tsx'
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
      <main
        data-auth-form=""
        className="flex min-h-dvh flex-col items-center justify-center scheme-light bg-white px-oai-8 py-12 text-[#0D0D0D] font-[Inter,var(--font-oai-sans)]"
      >
        <div className="w-full max-w-[372px]">
          <TenshoSvg respectReducedMotion className="mx-auto mb-10 block h-7 w-auto max-w-full" />

          <section aria-labelledby="auth-title">
            <header className="mb-8 grid gap-oai-4 text-center">
              <h1 id="auth-title" className="text-[30.9px] leading-10 font-medium tracking-[-0.64px]">{title}</h1>
              <p className="text-sm text-[#6B6B6B]">{subtitle}</p>
            </header>

            {error ? (
              <div className="mb-8 [--color-oai-text-primary:#0D0D0D] [--color-oai-icon-red:#B42318] [--color-oai-accent-red:#E02E2A]">
                <Alert tone="error" title={error} />
              </div>
            ) : null}

            {children}

            {footer ? <div className="mt-oai-12 text-center text-[15.5px]">{footer}</div> : null}
          </section>
        </div>
      </main>
    )
  }
}

export function AuthSubmit(handle: Handle<{ label: string }>) {
  return () => <button type="submit" className={`h-[52px] w-full rounded-full bg-[#0D0D0D] text-base font-normal text-white hover:bg-[#2B2B2B] ${focusOutline}`}>
    {handle.props.label}
  </button>
}
