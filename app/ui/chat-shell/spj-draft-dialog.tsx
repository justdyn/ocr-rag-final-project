import { SpjDraftStepper } from '../spj-draft-stepper.tsx'
import type { SpjDraftSerializable } from '../spj-review-panel.tsx'
import type { ChatMessage } from '../../utils/chat-types.ts'

export function renderSpjDraftDialog({ draft, opener, onClose, onGenerated }: {
  draft: SpjDraftSerializable | null
  opener: HTMLElement | null
  onClose: () => void
  onGenerated: (message: ChatMessage) => void
}) {
  return <SpjDraftStepper key={draft?.id} draft={draft} opener={opener} onClose={onClose} onGenerated={onGenerated} />
}
