import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'

import { localPreference } from './local-preference.ts'
import { REVIEWER_VIEW_KEY, parseReviewerView, resolveReviewerView, reviewerViewPref } from './reviewer-view-pref.ts'

let globals = globalThis as Record<string, unknown>
afterEach(() => { Reflect.deleteProperty(globals, 'window') })

function fakeStorage(seed: Record<string, string> = {}) {
  let data = new Map(Object.entries(seed))
  return { data, getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value) }, removeItem: (key: string) => { data.delete(key) } }
}

describe('localPreference', () => {
  it('reads nothing and writes nothing on the server', () => {
    let pref = localPreference('k', (raw) => raw)
    assert.equal(pref.read(), null)
    assert.doesNotThrow(() => pref.write('x'))
  })

  it('round-trips through localStorage and drops values that fail to parse', () => {
    let storage = fakeStorage({ k: 'bogus' })
    globals.window = { localStorage: storage }
    let pref = localPreference('k', (raw) => (raw === 'a' || raw === 'b' ? raw : null))
    assert.equal(pref.read(), null)
    pref.write('a')
    assert.equal(pref.read(), 'a')
    pref.clear()
    assert.equal(storage.data.has('k'), false)
  })

  it('survives a browser that blocks storage', () => {
    globals.window = Object.defineProperty({}, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError') } })
    let pref = localPreference('k', (raw) => raw)
    assert.equal(pref.read(), null)
    assert.doesNotThrow(() => pref.write('x'))
  })

  it('keeps going when the store is full', () => {
    globals.window = { localStorage: { getItem: () => null, setItem: () => { throw new DOMException('full', 'QuotaExceededError') } } }
    assert.doesNotThrow(() => localPreference('k', (raw) => raw).write('x'))
  })
})

describe('reviewer view preference', () => {
  it('stores split or full under its own key', () => {
    let storage = fakeStorage()
    globals.window = { localStorage: storage }
    reviewerViewPref.write('full')
    assert.equal(storage.data.get(REVIEWER_VIEW_KEY), 'full')
    assert.equal(reviewerViewPref.read(), 'full')
    assert.equal(parseReviewerView('full-chat'), null)
  })

  it('lets an explicit ?view= win, then the saved choice, then split', () => {
    assert.equal(resolveReviewerView('split', 'full'), 'split')
    assert.equal(resolveReviewerView(null, 'full'), 'full')
    assert.equal(resolveReviewerView('nonsense', null), 'split')
  })
})
