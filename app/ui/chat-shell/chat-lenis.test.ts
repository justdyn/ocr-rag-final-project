import assert from 'node:assert/strict'
import { it } from 'node:test'

import { CHAT_LENIS_OPTIONS, keepNativeScroll, smoothChatScroll, syncLenisToScroll } from './chat-lenis.ts'

function node(localName: string, attrs: Record<string, string> = {}, size = { scrollHeight: 0, clientHeight: 0 }) {
  return { localName, getAttribute: (name: string) => attrs[name] ?? null, ...size } as unknown as HTMLElement
}

it('lets an overflowing composer textarea and open menus scroll natively', () => {
  assert.equal(keepNativeScroll(node('textarea', {}, { scrollHeight: 300, clientHeight: 120 })), true)
  assert.equal(keepNativeScroll(node('textarea', {}, { scrollHeight: 120, clientHeight: 120 })), false, 'a short textarea scrolls the thread')
  assert.equal(keepNativeScroll(node('div', { role: 'menu' })), true)
  assert.equal(keepNativeScroll(node('ul', { role: 'listbox' })), true)
  assert.equal(keepNativeScroll(node('div', { role: 'dialog' })), false)
})

it('keeps the scroll limit live while a reply streams and leaves touch native', () => {
  assert.equal(CHAT_LENIS_OPTIONS.naiveDimensions, true)
  assert.equal(CHAT_LENIS_OPTIONS.autoResize, false)
  assert.equal(CHAT_LENIS_OPTIONS.syncTouch, false)
})

it('resets Lenis only when its cached position drifted from the live scroll', () => {
  let resets = 0
  let fake = (animatedScroll: number) => ({ animatedScroll, actualScroll: 1212, reset: () => { resets += 1 } })
  syncLenisToScroll(fake(1212.5))
  assert.equal(resets, 0)
  syncLenisToScroll(fake(1207))
  assert.equal(resets, 1)
})

it('stays native under reduced motion', () => {
  let globals = globalThis as Record<string, unknown>
  globals.window = { matchMedia: () => ({ matches: true }) }
  try {
    assert.equal(smoothChatScroll({} as HTMLElement, new AbortController().signal), null)
  } finally { Reflect.deleteProperty(globals, 'window') }
})
