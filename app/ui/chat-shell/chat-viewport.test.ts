import assert from 'node:assert/strict'
import { afterEach, beforeEach, it } from 'node:test'

import type { ViewportResize } from '../../utils/chat-scroll.ts'
import { observeChatViewport } from './chat-viewport.ts'

let globals = globalThis as Record<string, unknown>
let savedObserver = globals.ResizeObserver
let fire = () => {}
let observed: unknown[] = []
let disconnected = 0

beforeEach(() => {
  observed = []
  disconnected = 0
  globals.ResizeObserver = class {
    constructor(callback: () => void) { fire = callback }
    observe(node: unknown) { observed.push(node) }
    disconnect() { disconnected += 1 }
  }
})

afterEach(() => { globals.ResizeObserver = savedObserver })

function setup() {
  let region = { clientHeight: 768 }
  let content = { offsetHeight: 1800 }
  let changes: ViewportResize[] = []
  let abort = new AbortController()
  let start = () => observeChatViewport(
    region as HTMLElement, content as HTMLElement, (change) => { changes.push(change) }, abort.signal,
  )
  return { region, content, changes, abort, start }
}

it('reports no change on the first callback at unchanged sizes', () => {
  let { region, content, changes, start } = setup()
  start()
  assert.deepEqual(observed, [region, content])
  fire()
  assert.deepEqual(changes, [{ clientHeight: 768, prevClientHeight: 768, contentGrew: false }])
})

it('reports a region shrink once, then content growth against the latest sizes', () => {
  let { region, content, changes, start } = setup()
  start()
  region.clientHeight = 411
  fire()
  content.offsetHeight = 2100
  fire()
  content.offsetHeight = 1900
  fire()
  assert.deepEqual(changes, [
    { clientHeight: 411, prevClientHeight: 768, contentGrew: false },
    { clientHeight: 411, prevClientHeight: 411, contentGrew: true },
    { clientHeight: 411, prevClientHeight: 411, contentGrew: false },
  ])
})

it('disconnects on abort', () => {
  let { abort, start } = setup()
  start()
  assert.equal(disconnected, 0)
  abort.abort()
  assert.equal(disconnected, 1)
})

it('does nothing without ResizeObserver', () => {
  globals.ResizeObserver = undefined
  let { changes, start } = setup()
  assert.doesNotThrow(start)
  assert.deepEqual({ observed, changes }, { observed: [], changes: [] })
})
