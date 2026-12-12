import type { Handle } from 'remix/component'
import type { SpjOutput } from '../utils/chat-types.ts'
import { ChatFileCards } from './chat-file-cards.tsx'

export function SpjOutputHistory(handle: Handle<{ outputs: SpjOutput[]; conversationId: string }>) {
  return () => {
    let { outputs, conversationId } = handle.props
    if (!outputs.length) return null
    let ordered = [...outputs].sort((a, b) => a.version - b.version)
    let latest = ordered.at(-1)!
    let older = ordered.slice(0, -1).reverse()
    return <section aria-label="File draft SPJ">
    <h2>File draft SPJ terbaru</h2>
    <ChatFileCards output={latest} conversationId={conversationId} />
    {older.length ? <details>
      <summary>Versi sebelumnya ({older.length})</summary>
      {older.map((output) => <section key={output.id} aria-label={`Draft SPJ versi ${output.version}`}>
        <h3>Versi {output.version}</h3><ChatFileCards output={output} conversationId={conversationId} />
      </section>)}
    </details> : null}
    </section>
  }
}
