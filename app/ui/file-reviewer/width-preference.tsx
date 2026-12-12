import type { Handle, RemixNode } from 'remix/component'

export function ReviewerWidthPreference(handle: Handle<{ width?: number; children: RemixNode }, number | undefined>) {
  handle.context.set(handle.props.width)
  return () => handle.props.children
}
