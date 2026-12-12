import type { Handle } from 'remix/component'

import { routes } from '../routes.ts'
import type { SpjOutput } from '../utils/chat-types.ts'
import { FileArtifactCard } from './primitives/file-artifact-card.tsx'

export function openFileArtifact(id: string, event: MouseEvent, trigger: HTMLButtonElement) {
  window.dispatchEvent(new window.CustomEvent('file-reviewer:open', {
    detail: { id, trigger, pointer: event.detail > 0 },
  }))
}

export function ChatFileCards(handle: Handle<{ output: SpjOutput; conversationId?: string }>) {
  return () => {
    let { output, conversationId } = handle.props
    return <ul className="my-oai-6 grid min-w-0 list-none gap-oai-4 p-0" aria-label="SPJ output files">
      {output.files.map(({ kind, filename }) => {
        let href = routes.spjOutput.file.href({ outputId: output.id, kind })
        let props = { filename, version: output.version, downloadHref: href }
        let previewId = `spj:${output.id}:${kind}`
        let previewHref = conversationId
          ? routes.chat.show.href({ conversationId }) + '?' + new URLSearchParams({ preview: previewId, view: 'split' })
          : undefined
        return <li key={kind} className="min-w-0">
          {previewHref
            ? <FileArtifactCard {...props} kind={kind} previewHref={previewHref} />
            : <FileArtifactCard {...props} kind={kind}
                onPreview={(event, trigger) => openFileArtifact(previewId, event, trigger)} />}
        </li>
      })}
    </ul>
  }
}
