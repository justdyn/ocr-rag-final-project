/**
 * Login page UI — route-local under actions/login (single-route owner, styleguide §2.1).
 */
import type { Handle } from 'remix/component'

import { routes } from '../../routes.ts'
import { AuthShell } from '../../ui/auth-shell.tsx'
import { Button, focusOutline } from '../../ui/primitives/button.tsx'
import { Document } from '../../ui/document.tsx'
import { FormField } from '../../ui/form-field.tsx'
import { Onboarding } from './onboarding.tsx'

export type LoginPageProps = {
  error?: string
  email?: string
  returnTo?: string
  showOnboarding?: boolean
}

export function LoginPage(handle: Handle<LoginPageProps>) {
  return () => {
    let { error, email = '', returnTo, showOnboarding = false } = handle.props
    let action = routes.login.action.href()

    return (
      <Document title="Sign in · Tensho">
        {/* Splash + form stay mounted (Remix soft-nav hydration). Hide via data-show. */}
        <Onboarding show={showOnboarding} />
        <AuthShell
          title="Sign in"
          subtitle="Welcome back! Please enter your details."
          error={error}
          footer={
            <>
              No account?{' '}
              <a
                href={routes.register.index.href()}
                className={`font-semibold text-oai-text-primary underline-offset-2 hover:underline ${focusOutline}`}
              >
                Create one
              </a>
            </>
          }
        >
          <form method="post" action={action} className="grid gap-oai-8">
            {returnTo ? <input type="hidden" name="returnTo" value={returnTo} /> : null}
            <FormField
              id="email"
              name="email"
              label="Email"
              type="email"
              autocomplete="email"
              defaultValue={email}
            />
            <FormField
              id="password"
              name="password"
              label="Password"
              type="password"
              autocomplete="current-password"
            />
            <Button type="submit" variant="primary" size="lg">
              Sign in
            </Button>
          </form>
        </AuthShell>
      </Document>
    )
  }
}
