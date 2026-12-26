import type { RemixNode } from 'remix/component'
import { Alert } from './primitives/alert.tsx'

export const SPJ_CONFIRMED_COPY = 'Draft sudah dikonfirmasi dan dikunci. Unduh hasilnya dari percakapan.'

/** Shown above a confirmed draft's read-only content in the wizard and the full-page review. */
export function spjConfirmedBanner(action: RemixNode) {
  return <div className="pb-oai-6" data-spj-confirmed-banner=""><Alert tone="info" title={SPJ_CONFIRMED_COPY} action={action} /></div>
}
