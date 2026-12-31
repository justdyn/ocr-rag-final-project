import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { canResendAt, lastLockedIndex, planResend } from './chat-resend.ts'
import type { ChatMessage } from './chat-types.ts'

function turn(localId: string, role: ChatMessage['role'], extra: Partial<ChatMessage> = {}): ChatMessage {
  return { localId, role, content: `${localId} text`, sources: [], ...extra }
}

let output = { id: 'o1', version: 1, files: [] }

describe('planResend', () => {
  it('cuts at the chosen user turn and keeps everything above it', () => {
    let thread = [turn('u1', 'user', { messageId: 'm-u1' }), turn('a1', 'assistant'), turn('u2', 'user', { messageId: 'm-u2' }), turn('a2', 'assistant')]
    let plan = planResend(thread, 'u2')
    assert.ok(plan)
    assert.deepEqual(plan.prefix.map((m) => m.localId), ['u1', 'a1'])
    assert.equal(plan.prompt.localId, 'u2')
    assert.equal(plan.editFromMessageId, 'm-u2')
  })

  it('resends an unpersisted prompt without a server cut', () => {
    let plan = planResend([turn('u1', 'user')], 'u1')
    assert.equal(plan?.editFromMessageId, null)
  })

  it('refuses assistant turns and unknown ids', () => {
    let thread = [turn('u1', 'user'), turn('a1', 'assistant')]
    assert.equal(planResend(thread, 'a1'), null)
    assert.equal(planResend(thread, 'missing'), null)
  })

  it('locks every turn at or above an SPJ package', () => {
    let thread = [turn('u1', 'user'), turn('a1', 'assistant', { spj_output: output }), turn('u2', 'user'), turn('a2', 'assistant')]
    assert.equal(lastLockedIndex(thread), 1)
    assert.equal(canResendAt(thread, 0), false)
    assert.equal(planResend(thread, 'u1'), null)
    assert.equal(canResendAt(thread, 2), true)
  })
})
