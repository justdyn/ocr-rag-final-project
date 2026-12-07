import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'

import { focusableWithin, lockScroll, restoreFocus, trapTab } from './modal-focus.ts'

type Fake = { disabled?: boolean; offsetParent: object | null; focused: boolean; focus(): void }

let globals = globalThis as Record<string, unknown>
let original = globals.document

function fake(over: Partial<Fake> = {}): HTMLElement {
  let el = { offsetParent: {}, focused: false, ...over } as Fake
  el.focus = () => {
    el.focused = true
    ;(globals.document as { activeElement: unknown }).activeElement = el
  }
  return el as unknown as HTMLElement
}

function setup(nodes: HTMLElement[]) {
  let root = { querySelectorAll: () => nodes } as unknown as HTMLElement
  globals.document = { activeElement: null, body: { style: { overflow: '' } } }
  return root
}

function active(el: HTMLElement) {
  ;(globals.document as { activeElement: unknown }).activeElement = el
}

function key(shift: boolean, name = 'Tab') {
  let prevented = false
  let event = { key: name, shiftKey: shift, preventDefault: () => (prevented = true) } as unknown as KeyboardEvent
  return { event, prevented: () => prevented }
}

afterEach(() => {
  globals.document = original
})

describe('focusableWithin', () => {
  it('drops disabled and hidden nodes', () => {
    let ok = fake()
    let root = setup([fake({ disabled: true }), ok, fake({ offsetParent: null })])
    assert.deepEqual(focusableWithin(root), [ok])
  })
})

describe('trapTab', () => {
  it('wraps forward from the last node to the first', () => {
    let first = fake()
    let last = fake()
    let root = setup([first, last])
    active(last)
    let { event, prevented } = key(false)
    trapTab(event, root)
    assert.equal(prevented(), true)
    assert.equal((first as unknown as Fake).focused, true)
  })

  it('wraps backward from the first node to the last', () => {
    let first = fake()
    let last = fake()
    let root = setup([first, last])
    active(first)
    let { event, prevented } = key(true)
    trapTab(event, root)
    assert.equal(prevented(), true)
    assert.equal((last as unknown as Fake).focused, true)
  })

  it('from the dialog root: Tab goes to the first node, Shift+Tab to the last', () => {
    let [a, b, c] = [fake(), fake(), fake()]
    let root = setup([a, b, c])
    active(root) // focus sits on the dialog itself
    let forward = key(false)
    trapTab(forward.event, root)
    assert.equal(forward.prevented(), true)
    assert.equal((a as unknown as Fake).focused, true)

    active(root)
    let backward = key(true)
    trapTab(backward.event, root)
    assert.equal(backward.prevented(), true)
    assert.equal((c as unknown as Fake).focused, true)
  })

  it('leaves middle focus, other keys and empty modals alone', () => {
    let b = fake()
    let root = setup([fake(), b, fake()])
    active(b)
    let mid = key(false)
    trapTab(mid.event, root)
    let other = key(false, 'Enter')
    trapTab(other.event, root)
    let empty = key(false)
    trapTab(empty.event, setup([]))
    assert.deepEqual([mid.prevented(), other.prevented(), empty.prevented()], [false, false, false])
  })
})

describe('lockScroll / restoreFocus', () => {
  it('hides body scroll and releases it on teardown', () => {
    setup([])
    let body = (globals.document as { body: { style: { overflow: string } } }).body
    let release = lockScroll()
    assert.equal(body.style.overflow, 'hidden')
    release()
    assert.equal(body.style.overflow, '')
  })

  it('returns focus to the opener, and tolerates none', () => {
    setup([])
    let opener = fake()
    restoreFocus(opener)
    assert.equal((opener as unknown as Fake).focused, true)
    restoreFocus(null)
  })
})
