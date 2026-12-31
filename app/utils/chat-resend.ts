/**
 * Retry / edit planning for user turns. Pure: the main panel applies the plan,
 * the backend repeats the same cut (`edit_from_message_id`) on the stored thread.
 */
import type { ChatMessage } from './chat-types.ts'

export type ResendPlan = {
  /** Turns kept above the resent prompt. */
  prefix: ChatMessage[]
  prompt: ChatMessage
  /** Persisted id to cut at; null when the turn never reached the server. */
  editFromMessageId: string | null
}

/**
 * Index of the last turn carrying an SPJ package, or -1. Turns at or before it
 * cannot be resent: the cut would delete versioned output files.
 */
export function lastLockedIndex(messages: ChatMessage[]): number {
  for (let index = messages.length - 1; index >= 0; index--) {
    if (messages[index]!.spj_output) return index
  }
  return -1
}

export function canResendAt(messages: ChatMessage[], index: number): boolean {
  let message = messages[index]
  return Boolean(message && message.role === 'user' && message.content && index > lastLockedIndex(messages))
}

export function planResend(messages: ChatMessage[], localId: string): ResendPlan | null {
  let index = messages.findIndex((message) => message.localId === localId)
  if (index < 0 || !canResendAt(messages, index)) return null
  let prompt = messages[index]!
  return { prefix: messages.slice(0, index), prompt, editFromMessageId: prompt.messageId ?? null }
}
