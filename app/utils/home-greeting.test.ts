import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { HOME_GREETING_FALLBACK, homeGreeting } from './home-greeting.ts'

describe('homeGreeting', () => {
  it('returns a stable greeting for the same user and UTC date', () => {
    let input = { displayName: 'Oh Hyeondo', userId: 'user-1', dateKey: '2026-12-08' }
    assert.equal(homeGreeting(input), 'What are we working on today, Oh Hyeondo?')
    assert.equal(homeGreeting(input), 'What are we working on today, Oh Hyeondo?')
    assert.equal(homeGreeting({ ...input, dateKey: '2026-12-09' }), 'Good to see you, Oh Hyeondo.')
    assert.equal(
      homeGreeting({ displayName: 'Maya Chen', userId: 'acct-42', dateKey: '2026-12-08' }),
      'Ready when you are, Maya Chen.',
    )
  })

  it('keeps names up to 24 characters and shortens longer names to first token', () => {
    let base = { userId: 'u', dateKey: '2026-12-08' }
    assert.match(homeGreeting({ ...base, displayName: '123456789012345678901234' }), /123456789012345678901234/)
    assert.match(homeGreeting({ ...base, displayName: 'Muhammad Rizky Aditya Pratama Nugroho' }), /Muhammad/)
    assert.doesNotMatch(homeGreeting({ ...base, displayName: 'Muhammad Rizky Aditya Pratama Nugroho' }), /Rizky/)
  })

  it('uses the fallback for an empty name and leaves markup-looking names as text', () => {
    let base = { userId: 'u', dateKey: '2026-12-08' }
    assert.equal(homeGreeting({ ...base, displayName: '   ' }), HOME_GREETING_FALLBACK)
    assert.equal(homeGreeting({ ...base }), HOME_GREETING_FALLBACK)
    assert.match(homeGreeting({ ...base, displayName: '<b>x</b>' }), /<b>x<\/b>/)
  })
})
