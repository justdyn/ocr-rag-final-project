import assert from 'node:assert/strict'
import { test } from 'node:test'
import { scrollFade } from './scroll-fade.ts'

test('scroll fade identifies top, middle, bottom and non-scrollable lists', () => {
  assert.deepEqual(scrollFade({ scrollTop: 0, clientHeight: 100, scrollHeight: 200 }), { top: false, bottom: true })
  assert.deepEqual(scrollFade({ scrollTop: 50, clientHeight: 100, scrollHeight: 200 }), { top: true, bottom: true })
  assert.deepEqual(scrollFade({ scrollTop: 99.5, clientHeight: 100, scrollHeight: 200 }), { top: true, bottom: false })
  assert.deepEqual(scrollFade({ scrollTop: 0, clientHeight: 100, scrollHeight: 100 }), { top: false, bottom: false })
})
