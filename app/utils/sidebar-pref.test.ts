import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { parseSidebarPref, readSidebarPref, serializeSidebarPref, sidebarDragPref, sidebarLimit } from './sidebar-pref.ts'

test('sidebar preference validates, clamps, and round-trips both fields', () => {
  assert.deepEqual(parseSidebarPref('w=340;c=1'), { width: 340, collapsed: true })
  assert.deepEqual(parseSidebarPref('w=999;c=0'), { width: 420, collapsed: false })
  assert.deepEqual(parseSidebarPref('w=1;c=0'), { width: 220, collapsed: false })
  for (const invalid of [undefined, 'w=300;c=2', 'w=NaN;c=0', 'w=300;c=0;x=1', 'w=300']) {
    assert.deepEqual(parseSidebarPref(invalid), { width: 260, collapsed: false })
  }
  const pref = { width: 310, collapsed: true }
  assert.deepEqual(readSidebarPref('another=1; tensho_sidebar=' + encodeURIComponent(serializeSidebarPref(pref))), pref)
  assert.deepEqual(readSidebarPref('tensho_sidebar=%'), { width: 260, collapsed: false })
})

test('sidebar drag snaps and restores without forgetting the last width', () => {
  assert.deepEqual(sidebarDragPref({ width: 340, collapsed: false }, 170, 420), { width: 340, collapsed: true })
  assert.deepEqual(sidebarDragPref({ width: 340, collapsed: true }, 120, 420), { width: 340, collapsed: true })
  assert.deepEqual(sidebarDragPref({ width: 340, collapsed: true }, 121, 420), { width: 340, collapsed: false })
  assert.deepEqual(sidebarDragPref({ width: 260, collapsed: false }, 500, sidebarLimit(1280, true)), { width: 344, collapsed: false })
  assert.equal(sidebarLimit(1024, true), 420)
})
