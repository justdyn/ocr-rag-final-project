import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canSendTurn, type ComposerAttachment } from './composer-attachments.ts'
import { imageCompressionDimensions } from './image-compress.ts'

test('Send accepts attachments at every active stage and rejects failures', () => {
  let row = (status: ComposerAttachment['status']): ComposerAttachment =>
    ({ localId: 'local', filename: 'receipt.jpg', fileId: null, status, error: null })
  assert.equal(canSendTurn(' ', []), false)
  assert.equal(canSendTurn('Question', []), true)
  for (let status of ['uploading', 'pending', 'processing', 'ready'] as const) {
    assert.equal(canSendTurn('', [row(status)]), true)
  }
  assert.equal(canSendTurn('Question', [row('failed')]), false)
})

test('image compression preserves aspect ratio and skips small images', () => {
  assert.equal(imageCompressionDimensions(2400, 1800, 1572864), null)
  assert.deepEqual(imageCompressionDimensions(2400, 1800, 1572865), { width: 2400, height: 1800 })
  assert.deepEqual(imageCompressionDimensions(3000, 4000, 10), { width: 1800, height: 2400 })
  assert.deepEqual(imageCompressionDimensions(1, 10000, 10), { width: 1, height: 2400 })
})
