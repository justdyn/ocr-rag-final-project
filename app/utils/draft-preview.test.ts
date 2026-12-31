import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ComposerAttachment } from './composer-attachments.ts'
import { draftPreviewCandidates, mergePreviewCandidates, resolveVanishedDraft, sameDraftCandidates } from './draft-preview.ts'

let row = (localId: string, filename: string, patch: Partial<ComposerAttachment> = {}): ComposerAttachment => ({
  localId, filename, fileId: null, status: 'uploading', error: null, previewUrl: `blob:${localId}`, ...patch,
})

describe('draft preview candidates', () => {
  it('keeps only png/jpg/jpeg rows that have a preview URL, in strip order', () => {
    let list = draftPreviewCandidates([
      row('a', 'nota.JPEG', { fileId: 'f1' }), row('b', 'scan.pdf'), row('c', 'x.jpg'),
      row('d', 'anim.gif'), row('e', 'y.png', { previewUrl: null }), row('f', 'z.png'),
    ])
    assert.deepEqual(list.map((item) => item.id), ['draft:a', 'draft:c', 'draft:f'])
    assert.deepEqual(list[0], { id: 'draft:a', filename: 'nota.JPEG', kind: 'image', src: 'blob:a', draft: { fileId: 'f1' } })
  })

  it('lists sent files before drafts', () => {
    let sent = [{ id: 'f9', filename: 'sent.png', kind: 'image' as const }]
    assert.deepEqual(mergePreviewCandidates(sent, draftPreviewCandidates([row('a', 'a.png')])).map((item) => item.id), ['f9', 'draft:a'])
  })

  it('ignores status-only changes but not a new file id', () => {
    let before = draftPreviewCandidates([row('a', 'a.png', { fileId: 'f1', status: 'processing' })])
    assert.equal(sameDraftCandidates(before, draftPreviewCandidates([row('a', 'a.png', { fileId: 'f1', status: 'ready' })])), true)
    assert.equal(sameDraftCandidates(before, draftPreviewCandidates([row('a', 'a.png', { fileId: 'f2' })])), false)
    assert.equal(sameDraftCandidates(before, []), false)
  })

  it('switches to the sent copy, and closes when the file id is null or was not sent', () => {
    let sent = [{ id: 'f1', filename: 'a.png', kind: 'image' as const }]
    assert.deepEqual(resolveVanishedDraft('draft:a', 'f1', sent), { action: 'switch', id: 'f1' })
    assert.deepEqual(resolveVanishedDraft('draft:a', null, sent), { action: 'close' })
    assert.deepEqual(resolveVanishedDraft('draft:a', 'f2', sent), { action: 'close' })
  })
})
