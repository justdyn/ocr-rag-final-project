/**
 * Register page UI — route-local under actions/register (single-route owner).
 */
import type { Handle } from 'remix/component'

import { routes } from '../../routes.ts'
import { loginHref } from '../../utils/login-href.ts'
import { AuthShell, AuthSubmit } from '../../ui/auth-shell.tsx'
import { focusOutline } from '../../ui/primitives/button.tsx'
import { Document } from '../../ui/document.tsx'
import { AuthField, AuthPasswordField } from '../../ui/auth-field.tsx'

export type RegisterPageProps = {
  error?: string
  email?: string
  name?: string
  fieldErrors?: {
    email?: string
    password?: string
    name?: string
  }
}

export function RegisterPage(handle: Handle<RegisterPageProps>) {
  return () => {
    let { error, email = '', name = '', fieldErrors } = handle.props
    let action = routes.register.action.href()

    return (
      <Document title="Create account · Tensho">
        <AuthShell
          title="Create account"
          subtitle="Create an account to get started."
          error={error}
          footer={
            <>
              Already registered?{' '}
              <a
                href={loginHref()}
                className={`font-normal text-[#2F4FD8] underline-offset-2 hover:underline ${focusOutline}`}
              >
                Sign in
              </a>
            </>
          }
        >
          <form method="post" action={action} className="grid gap-oai-6">
            <AuthField
              id="name"
              name="name"
              label="Name"
              type="text"
              autocomplete="name"
              defaultValue={name}
              error={fieldErrors?.name}
            />
            <AuthField
              id="email"
              name="email"
              label="Email"
              type="email"
              autocomplete="email"
              defaultValue={email}
              error={fieldErrors?.email}
            />
            <AuthPasswordField
              id="password"
              name="password"
              label="Password"
              autocomplete="new-password"
              error={fieldErrors?.password}
              hint="At least 8 characters."
            />
            <AuthSubmit label="Create account" />
          </form>
        </AuthShell>
      </Document>
    )
  }
}
