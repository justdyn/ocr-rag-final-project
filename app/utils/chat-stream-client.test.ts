/**
 * Unit tests for applyChatSseFrame accumulation — characterization for the
 * Markdown pipeline swap: `content` is the canonical append-only string.
 * Pure utils — no DOM shim needed.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { applyChatSseFrame, runKnowledgeChatStream, type ChatStreamMutableState } from './chat-stream-client.ts'
import type { ChatMessage } from './chat-types.ts'

function stateWith(message: Partial<ChatMessage>): ChatStreamMutableState {
  return {
    messages: [
      {
        localId: 'asst-1',
        role: 'assistant',
        content: '',
        sources: [],
        ...message,
      } as ChatMessage,
    ],
    conversationId: null,
    conversationTitle: null,
    streamError: null,
  }
}

describe('applyChatSseFrame', () => {
  it('accumulates token deltas into content verbatim', () => {
    let state = stateWith({})
    applyChatSseFrame('token', { delta: '# Heading\n\n' }, state, 0)
    applyChatSseFrame('token', { delta: 'Body **bold** [1]' }, state, 0)
    assert.equal(state.messages[0]!.content, '# Heading\n\nBody **bold** [1]')
  })

  it('records sources before tokens and keeps them across frames', () => {
    let state = stateWith({})
    applyChatSseFrame('sources', { sources: [{ id: 1, text: 'chunk' }] }, state, 0)
    applyChatSseFrame('token', { delta: 'Answer [1]' }, state, 0)
    assert.equal(state.messages[0]!.sources.length, 1)
    assert.equal(state.messages[0]!.content, 'Answer [1]')
  })

  it('sources frame can pin conversationId early (before done)', () => {
    let state = stateWith({})
    applyChatSseFrame(
      'sources',
      { sources: [{ id: 1, text: 'chunk' }], conversation_id: 'c-early' },
      state,
      0,
    )
    assert.equal(state.conversationId, 'c-early')
    assert.equal(state.messages[0]!.sources.length, 1)
  })

  it('sources frame stamps the persisted id on the prompt so it can be retried', () => {
    let state = stateWith({})
    state.messages.unshift({ localId: 'user-1', role: 'user', content: 'hi', sources: [] })
    applyChatSseFrame('sources', { sources: [], user_message_id: 'm-user' }, state, 1)
    assert.equal(state.messages[0]!.messageId, 'm-user')
    assert.equal(state.messages[1]!.messageId, undefined)
  })

  it('ignores empty deltas', () => {
    let state = stateWith({ content: 'kept' })
    applyChatSseFrame('token', { delta: '' }, state, 0)
    assert.equal(state.messages[0]!.content, 'kept')
  })

  it('done sets conversationId, messageId, and the incomplete flag', () => {
    let state = stateWith({ content: 'partial answer' })
    applyChatSseFrame(
      'done',
      { conversation_id: 'c1', message_id: 'm1', incomplete: true },
      state,
      0,
    )
    assert.equal(state.conversationId, 'c1')
    assert.equal(state.messages[0]!.messageId, 'm1')
    assert.equal(state.messages[0]!.incomplete, true)
  })

  it('title frame sets conversationTitle and can pin conversationId', () => {
    let state = stateWith({})
    applyChatSseFrame(
      'title',
      { conversation_id: 'c-title', title: '  BM25 Hybrid RAG  ' },
      state,
      0,
    )
    assert.equal(state.conversationId, 'c-title')
    assert.equal(state.conversationTitle, 'BM25 Hybrid RAG')
  })

  it('title frame ignores blank titles', () => {
    let state = stateWith({})
    state.conversationTitle = 'kept'
    applyChatSseFrame('title', { conversation_id: 'c1', title: '   ' }, state, 0)
    assert.equal(state.conversationTitle, 'kept')
  })

  it('error maps a known code and flags partial content incomplete', () => {
    let state = stateWith({ content: 'partial answer' })
    applyChatSseFrame('error', { detail: 'upstream down', code: 'llm_upstream' }, state, 0)
    assert.equal(state.streamError?.code, 'llm_upstream')
    assert.equal(state.messages[0]!.incomplete, true)
  })

  it('error leaves an empty turn untouched (removed by caller)', () => {
    let state = stateWith({})
    applyChatSseFrame('error', { detail: 'nope' }, state, 0)
    assert.equal(state.streamError?.code, 'http_error')
    assert.equal(state.messages[0]!.incomplete, undefined)
  })

  it('ignores frames when the assistant index is invalid', () => {
    let state = stateWith({})
    applyChatSseFrame('token', { delta: 'x' }, state, -1)
    assert.equal(state.messages[0]!.content, '')
  })
})

it('batches token reads but delivers sources and the final reply immediately', async (t) => {
  let encoder = new TextEncoder()
  let chunks = [
    'event: sources\ndata: {"conversation_id":"conversation"}\n\n',
    'event: token\ndata: {"delta":"First "}\n\n',
    'event: token\ndata: {"delta":"reply"}\n\n',
    'event: done\ndata: {"message_id":"saved"}',
  ]
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    start(controller) {
      for (let chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })))
  let queued = 0
  let cancelled = 0
  let originals = {
    requestAnimationFrame: Object.getOwnPropertyDescriptor(globalThis, 'requestAnimationFrame'),
    cancelAnimationFrame: Object.getOwnPropertyDescriptor(globalThis, 'cancelAnimationFrame'),
  }
  Object.assign(globalThis, {
    requestAnimationFrame: () => ++queued,
    cancelAnimationFrame: () => { cancelled++ },
  })
  t.after(() => {
    for (let name of ['requestAnimationFrame', 'cancelAnimationFrame'] as const) {
      let descriptor = originals[name]
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else Reflect.deleteProperty(globalThis, name)
    }
  })

  let state = stateWith({})
  let paints: string[] = []
  await runKnowledgeChatStream({
    knowledgeId: 'knowledge', query: 'prompt', conversationId: null,
    state, assistantLocalId: 'asst-1',
    onUpdate: () => paints.push(state.messages[0]!.content),
  })
  assert.deepEqual(paints, ['', 'First reply'])
  assert.equal(queued, 1)
  assert.equal(cancelled, 1)
  assert.equal(state.conversationId, 'conversation')
  assert.equal(state.messages[0]!.messageId, 'saved')
})

it('sends edit_from_message_id only for a retry or edit', async (t) => {
  let bodies: Record<string, unknown>[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)))
    return new Response('event: done\ndata: {"message_id":"m"}\n\n')
  })
  for (let editFromMessageId of ['m-user', null]) {
    await runKnowledgeChatStream({
      knowledgeId: 'knowledge', query: 'again', conversationId: 'c1', editFromMessageId,
      state: stateWith({}), assistantLocalId: 'asst-1', onUpdate: () => {},
    })
  }
  assert.equal(bodies[0]!.edit_from_message_id, 'm-user')
  assert.equal('edit_from_message_id' in bodies[1]!, false)
})
