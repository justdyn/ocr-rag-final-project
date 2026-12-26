import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { MAX_UPLOAD_BYTES } from './file-errors.ts'
import { canAssignPhotoRole, matchPhotoRoles, photoFileError, photoGroupsForStores, withUploadedPhoto } from './spj-photo-roles.ts'

describe('matchPhotoRoles', () => {
  it('keeps a slot only when its file still has that role', () => {
    let groups = [{ vendor: 'v', store_photo: 'a', goods_photo: 'b' }, { store_photo: 'c', goods_photo: 'd' }]
    let roles = { a: 'store_photo', b: 'receipt', c: 'goods_photo', d: 'goods_photo' }
    assert.deepEqual(matchPhotoRoles(groups, roles), [
      { vendor: 'v', store_photo: 'a', goods_photo: '' },
      { store_photo: '', goods_photo: 'd' },
    ])
  })

  it('clears slots for unknown or missing ids', () => {
    assert.deepEqual(matchPhotoRoles([{}], {}), [{ store_photo: '', goods_photo: '' }])
  })
})

describe('canAssignPhotoRole', () => {
  it('keeps receipt evidence out of store and goods slots', () => {
    let receipt = { id: 'r', name: 'receipt.jpg', receipt_hint: true }
    assert.equal(canAssignPhotoRole(receipt, 'receipt'), true)
    assert.equal(canAssignPhotoRole(receipt, 'store_photo'), false)
    assert.equal(canAssignPhotoRole(receipt, 'goods_photo'), false)
  })
})

describe('photoGroupsForStores', () => {
  it('keeps extra groups with their store and assigns legacy groups by store order', () => {
    const groups = photoGroupsForStores([
      { vendor: 'Toko A', spby_index: 0 }, { vendor: 'Toko A cabang', spby_index: 0 },
      { vendor: 'Toko B', spby_index: 1 },
    ], 2)
    assert.deepEqual(groups.map(({ vendor, spby_index }) => [vendor, spby_index]), [
      ['Toko A', 0], ['Toko B', 1], ['Toko A cabang', 0],
    ])
    assert.deepEqual(photoGroupsForStores([{ vendor: 'Toko A' }, { vendor: 'Toko B' }], 2)
      .map(({ vendor, spby_index }) => [vendor, spby_index]), [['Toko A', 0], ['Toko B', 1]])
  })
})

describe('photoFileError', () => {
  it('accepts png/jpeg within the size limit', () => {
    assert.equal(photoFileError({ name: 'a.PNG', size: 10 }), null)
    assert.equal(photoFileError({ name: 'a.jpeg', size: 10 }), null)
  })

  it('rejects other types, empty files and oversize files', () => {
    assert.match(photoFileError({ name: 'a.pdf', size: 10 })!, /PNG atau JPEG/)
    assert.match(photoFileError({ name: 'a.png', size: 0 })!, /PNG atau JPEG/)
    assert.match(photoFileError({ name: 'a.png', size: MAX_UPLOAD_BYTES + 1 })!, /25 MiB/)
  })
})

describe('withUploadedPhoto', () => {
  it('adds the file, selects it, assigns its role and fills only the target slot', () => {
    let state = {
      evidence: [{ id: 'x', name: 'x.png' }], selected: ['x'], roles: { x: 'store_photo' },
      groups: [{ store_photo: 'x' }, {}],
    }
    let next = withUploadedPhoto(state, { id: 'y', name: 'y.png' }, 1, 'goods_photo')
    assert.deepEqual(next.selected, ['x', 'y'])
    assert.equal(next.roles.y, 'goods_photo')
    assert.deepEqual(next.groups, [{ store_photo: 'x' }, { goods_photo: 'y' }])
    assert.equal(next.evidence.length, 2)
    assert.equal(state.selected.length, 1)
  })
})
