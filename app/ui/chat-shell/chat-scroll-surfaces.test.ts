import assert from 'node:assert/strict'
import { beforeEach, it } from 'node:test'
import { parseHTML } from 'linkedom'

import type { ReviewerMode } from '../../utils/chat-scroll.ts'
import type { ChatMessage } from '../../utils/chat-types.ts'
import { createScrollSurfaces, firstVisibleFocusable, isInsideVisible } from './chat-scroll-surfaces.ts'

const PADDING = 52
const REGION_TOP = 10
Object.assign(globalThis, {
  getComputedStyle: (el: HTMLElement) => ({ paddingTop: `${PADDING}px`, position: el.getAttribute('data-position') }),
})

/** Ten messages in a fake scroller. Row height changes with the mode, as a rewrap does. */
function setup() {
  let { document } = parseHTML('<html><body><div data-chat-host=""><div data-chat-scroll=""><ul aria-live="polite"></ul></div></div></body></html>')
  let host = document.querySelector('[data-chat-host]') as HTMLElement
  let region = document.querySelector('[data-chat-scroll]') as HTMLElement
  let messages = Array.from({ length: 10 }, (_, i) => ({ localId: `m${i}` }) as ChatMessage)
  let layout = { rowHeight: 200, clientHeight: 500 }
  let maxTop = () => Math.max(0, PADDING + layout.rowHeight * messages.length - layout.clientHeight)
  let scrollTop = 0
  let rect = (top: number, height: number) => ({ top, height, bottom: top + height }) as DOMRect
  Object.defineProperties(region, {
    clientHeight: { get: () => layout.clientHeight },
    scrollHeight: { get: () => (layout.clientHeight ? maxTop() + layout.clientHeight : 0) },
    scrollTop: { get: () => scrollTop, set: (top: number) => { scrollTop = Math.min(Math.max(0, top), maxTop()) } },
  })
  region.getBoundingClientRect = () => rect(REGION_TOP, layout.clientHeight)
  let list = region.querySelector('ul')!
  messages.forEach((_, i) => {
    let row = document.createElement('li')
    let top = () => REGION_TOP + PADDING + i * layout.rowHeight - scrollTop
    row.getBoundingClientRect = () => rect(top(), layout.rowHeight)
    // A citation list inside the row; picking its `li` would shift every later index.
    row.innerHTML = '<ul><li>source</li></ul>'
    row.querySelector('li')!.getBoundingClientRect = () => rect(top() + 20, 20)
    list.append(row)
  })

  let following = true
  let pins = 0
  let tasks: (() => void)[] = []
  let surfaces = createScrollSurfaces({
    getRegion: () => region,
    getMessages: () => messages,
    getFollowing: () => following,
    setFollowing: (next) => { following = next },
    placeNow: (place) => place(region),
    pinNow: () => { pins += 1; region.scrollTop = maxTop() },
    syncFab: () => {},
    queueTask: (task) => { tasks.push(task) },
  })
  let modes: Record<ReviewerMode, typeof layout> = {
    none: { rowHeight: 200, clientHeight: 500 },
    split: { rowHeight: 330, clientHeight: 500 },
    full: { rowHeight: 0, clientHeight: 0 },
    'full-chat': { rowHeight: 260, clientHeight: 300 },
    'sheet-chat': { rowHeight: 300, clientHeight: 400 },
  }
  let go = (mode: ReviewerMode) => {
    surfaces.onRender(mode)
    Object.assign(layout, modes[mode])
    for (let task of tasks.splice(0)) task()
  }
  let scrollTo = (top: number) => { region.scrollTop = top; following = region.scrollTop === maxTop() }
  let place = () => {
    let index = Math.floor(scrollTop / layout.rowHeight)
    return { index, read: Number((scrollTop / layout.rowHeight - index).toFixed(6)) }
  }
  surfaces.onRender('none')
  return {
    host, region, messages, layout, surfaces, tasks, go, scrollTo, place, maxTop,
    get following() { return following }, set following(next) { following = next },
    get pins() { return pins },
  }
}

let t: ReturnType<typeof setup>
beforeEach(() => { t = setup() })

it('only records the mode on the first render', () => {
  assert.deepEqual({ tasks: t.tasks.length, pins: t.pins }, { tasks: 0, pins: 0 })
})

it('opens the floating chat at the bottom first, then gives each surface its own place back', () => {
  t.scrollTo(650)
  let page = t.place()
  t.go('full'); t.go('full-chat')
  assert.deepEqual({ pins: t.pins, following: t.following, top: t.region.scrollTop }, { pins: 1, following: true, top: t.maxTop() })

  t.scrollTo(300)
  let card = t.place()
  t.go('none')
  assert.deepEqual(t.place(), page, 'the page is back at its own message')
  assert.equal(t.following, false)

  t.go('full'); t.go('full-chat')
  assert.deepEqual(t.place(), card, 'the floating chat remembers too')
  assert.equal(t.pins, 1)
})

it('keeps the same point of the same message between none and split', () => {
  t.scrollTo(650)
  let before = t.place()
  t.go('split')
  assert.deepEqual(t.place(), before)
  t.go('none')
  assert.deepEqual(t.place(), before)
})

it('keeps the fraction read when the message halves in height', () => {
  t.scrollTo(650)
  t.surfaces.onRender('split')
  t.layout.rowHeight = 100
  for (let task of t.tasks.splice(0)) task()
  assert.equal(t.region.scrollTop, 325)
  assert.deepEqual(t.place(), { index: 3, read: 0.25 })
})

it('takes no snapshot while the chat is hidden', () => {
  t.scrollTo(650)
  let page = t.place()
  t.go('full')
  assert.equal(t.following, false, 'hiding the chat changes nothing')
  t.go('split')
  assert.deepEqual(t.place(), page)
})

it('pins a page that was following, and one that sits at the bottom with follow off', () => {
  t.scrollTo(t.maxTop())
  t.following = false
  t.go('full-chat'); t.scrollTo(0); t.go('none')
  assert.deepEqual({ top: t.region.scrollTop, following: t.following }, { top: t.maxTop(), following: true })
})

it('falls back to a pin when the anchor message is gone', () => {
  t.scrollTo(650)
  t.go('full-chat')
  t.messages.splice(3, 1, { localId: 'replaced' } as ChatMessage)
  t.scrollTo(0)
  t.go('none')
  assert.equal(t.region.scrollTop, t.maxTop())
})

it('reset forgets both places and never saves the old rows for the new chat', () => {
  t.scrollTo(650)
  t.go('full-chat'); t.scrollTo(300)
  t.surfaces.reset()
  t.go('none')
  assert.equal(t.pins, 1, 'the render after a reset neither saves nor restores')
  t.scrollTo(200)
  t.go('full-chat')
  assert.deepEqual({ pins: t.pins, top: t.region.scrollTop }, { pins: 2, top: t.maxTop() })
})

it('holds the place on every frame while the columns animate', () => {
  t.scrollTo(650)
  let page = t.place()
  t.go('full')
  assert.equal(t.surfaces.holdWhileColumnsMove(), false)
  t.host.style.gridTemplateColumns = '4px 900px'
  t.surfaces.onRender('split')
  for (let rowHeight of [3000, 900, 330]) {
    t.layout.rowHeight = rowHeight; t.layout.clientHeight = 500
    t.region.scrollTop = t.maxTop()
    t.following = true
    assert.equal(t.surfaces.holdWhileColumnsMove(), true)
    assert.deepEqual({ ...t.place(), following: t.following }, { ...page, following: false })
  }
})

function control(parent: Element, name: string, top: number, attrs: Record<string, string> = {}) {
  let el = parent.ownerDocument.createElement('button') as unknown as HTMLElement
  for (let [key, value] of Object.entries({ 'aria-label': name, ...attrs })) el.setAttribute(key, value)
  el.getBoundingClientRect = () => ({ top, bottom: top + 30 }) as DOMRect
  el.checkVisibility = () => attrs['data-hidden'] === undefined
  parent.append(el)
  return el
}

function addDock(position: string) {
  let dock = t.region.ownerDocument.createElement('div')
  dock.setAttribute('data-composer-dock', ''); dock.setAttribute('data-position', position)
  dock.getBoundingClientRect = () => ({ top: 400, bottom: 510 }) as DOMRect
  t.region.append(dock)
  return dock
}

it('counts a control under the sticky dock as hidden, but not one on the dock', () => {
  let row = t.region.querySelector('li')!
  let under = control(row, 'under', 380)
  assert.equal(isInsideVisible(t.region, control(row, 'above', 370)), true)
  assert.equal(isInsideVisible(t.region, under), true, 'no dock')
  let dock = addDock('sticky')
  assert.equal(isInsideVisible(t.region, under), false)
  assert.equal(isInsideVisible(t.region, control(dock, 'draft thumbnail', 420)), true)
  dock.setAttribute('data-position', 'static')
  assert.equal(isInsideVisible(t.region, under), true)
})

it('firstVisibleFocusable takes the first usable control in view, never one on the dock', () => {
  let rows = t.region.querySelectorAll('li')
  control(addDock('sticky'), 'Send', 300)
  control(rows[0]!, 'off screen', -200)
  control(rows[0]!, 'disabled', 100, { disabled: '' })
  control(rows[0]!, 'hidden', 110, { 'data-hidden': '' })
  let inert = t.region.ownerDocument.createElement('div')
  inert.setAttribute('inert', '')
  rows[0]!.append(inert)
  control(inert, 'inert', 120)
  control(rows[0]!, 'under dock', 390)
  assert.equal(firstVisibleFocusable(t.region), null)
  let first = control(rows[1]!, 'Copy response', 200)
  control(rows[1]!, 'later', 150)
  assert.equal(firstVisibleFocusable(t.region), first)
})

it('isInsideVisible needs the whole box between the header and the region bottom', () => {
  let at = (top: number, bottom: number) => ({ getBoundingClientRect: () => ({ top, bottom }) }) as HTMLElement
  assert.equal(isInsideVisible(t.region, at(62, 510)), true)
  assert.equal(isInsideVisible(t.region, at(61, 100)), false, 'under the glass header')
  assert.equal(isInsideVisible(t.region, at(400, 511)), false)
})
