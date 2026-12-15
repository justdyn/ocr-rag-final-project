import assert from 'node:assert/strict'
import { test } from 'node:test'

import { showWhileNavigating } from './navigation-loading.ts'

test('the loader appears after 300 ms and clears on supersession or failure', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const first = new AbortController()
  const second = new AbortController()
  const failed = Promise.withResolvers<never>()
  const seen: boolean[] = []
  showWhileNavigating(new Promise(() => {}), first.signal, value => seen.push(value))
  t.mock.timers.tick(299)
  assert.equal(seen.length, 0)
  t.mock.timers.tick(1)
  first.abort()
  showWhileNavigating(failed.promise, second.signal, value => seen.push(value))
  t.mock.timers.tick(300)
  failed.reject(new Error('Navigation failed'))
  await Promise.resolve()
  assert.deepEqual(seen, [true, false, true, false])
})
