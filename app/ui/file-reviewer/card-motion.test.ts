import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'

import { CLOSE_MOVE, CLOSE_SIZE, OPEN_MOVE, OPEN_SIZE, cardMotionRef, cardPoses, chatButtonBox, cornerClip, startCardMotion } from './card-motion.ts'

let globals = globalThis as Record<string, unknown>
let savedRef = cardMotionRef.current
let savedFrame = globals.requestAnimationFrame
afterEach(() => { cardMotionRef.current = savedRef; globals.requestAnimationFrame = savedFrame; Reflect.deleteProperty(globals, 'window') })

function fakeNode() {
  let style: Record<string, string> = {}
  let names: Record<string, string> = { 'will-change': 'willChange', 'clip-path': 'clipPath' }
  let attrs = new Set<string>()
  return {
    attrs,
    setAttribute: (name: string) => { attrs.add(name) },
    removeAttribute: (name: string) => { attrs.delete(name) },
    style: Object.assign(style, { removeProperty: (name: string) => { delete style[names[name] ?? name] } }),
  } as unknown as HTMLElement & { attrs: Set<string> }
}

/** Samples a `linear(...)` easing at progress t. */
function sample(easing: string, t: number) {
  let points = easing.slice(7, -1).split(',').map(Number)
  let at = t * (points.length - 1)
  let i = Math.min(points.length - 2, Math.floor(at))
  return points[i]! + (points[i + 1]! - points[i]!) * (at - i)
}

describe('card geometry', () => {
  let card = { left: 300, top: 300, width: 700, height: 500 }
  let button = chatButtonBox(1440, 900)

  it('clips to a box pinned at the bottom-right corner, sharing one frame between card and header', () => {
    assert.equal(cornerClip(card, card, 44, 44, 22), 'inset(456px 0px 0px 656px round 22px)')
    let header = { left: 300, top: 300, width: 700, height: 48 }
    // The header is the card's top band: same box, so its bottom inset reaches below it.
    assert.equal(cornerClip(header, card, 700, 500, 20), 'inset(0px 0px -452px 0px round 20px)')
  })

  it('opens from a quarter of the way toward the button and tucks fully into it', () => {
    assert.deepEqual(button, { left: 1372, top: 832, width: 44, height: 44 })
    let poses = cardPoses(card, card, button)
    // Card corner (1000, 800) to button corner (1416, 876).
    assert.equal(poses.start.transform, 'translate(104px, 19px)')
    assert.equal(poses.tucked.transform, 'translate(416px, 76px)')
    assert.equal(poses.tucked.clipPath, poses.start.clipPath)
    assert.equal('opacity' in poses.tucked, false, 'the box stays solid; only its content fades')
    assert.equal(poses.open.clipPath, 'inset(0px 0px 0px 0px round 20px)')
  })
})

describe('measured springs', () => {
  it('decelerate in both directions; only opening overshoots, by about 3%', () => {
    // Size: about 70% at 80ms and 95% at 150ms in the recording.
    assert.ok(Math.abs(sample(OPEN_SIZE.easing, 80 / OPEN_SIZE.duration) - 0.7) < 0.06)
    assert.ok(sample(OPEN_SIZE.easing, 150 / OPEN_SIZE.duration) > 0.92)
    let peak = Math.max(...OPEN_MOVE.easing.slice(7, -1).split(',').map(Number))
    assert.ok(peak > 1.015 && peak < 1.04, `open overshoot ${peak}`)
    for (let { easing } of [OPEN_SIZE, CLOSE_MOVE, CLOSE_SIZE]) assert.ok(Math.max(...easing.slice(7, -1).split(',').map(Number)) <= 1.0001)
    // Closing heads for the button ahead of shrinking.
    assert.ok(sample(CLOSE_MOVE.easing, 40 / CLOSE_MOVE.duration) > sample(CLOSE_SIZE.easing, 40 / CLOSE_SIZE.duration) + 0.2)
    // Not Framer's easeIn, which covers about 6% of the travel in the first fifth of the time.
    assert.ok(sample(OPEN_SIZE.easing, 0.2) > 0.5)
  })
})

describe('startCardMotion', () => {
  it('holds the first pose, grows the panel behind the content, and keeps the end pose until cleared', async () => {
    globals.window = { matchMedia: () => ({ matches: false }) }
    let frames: FrameRequestCallback[] = []
    globals.requestAnimationFrame = (run: FrameRequestCallback) => frames.push(run)
    let calls: { keyframes: Record<string, unknown>; duration: number; pseudo?: string }[] = []
    let finish: (() => void)[] = []
    let played = 0, cancelled = 0
    cardMotionRef.current = (_node, keyframes, timing, pseudo) => {
      calls.push({ keyframes, duration: timing.duration, pseudo })
      return { play() { played += 1 }, cancel() { cancelled += 1 }, onFinish(done) { finish.push(done) } }
    }
    let node = fakeNode()
    let motion = startCardMotion([
      { node, from: { transform: 'translate(100px, 20px)' }, to: { transform: 'translate(0px, 0px)' }, timing: OPEN_MOVE },
      { node, from: { clipPath: 'inset(1px)' }, to: { clipPath: 'inset(0px)' }, timing: OPEN_SIZE, pseudo: '::before' },
    ], { holdFrames: 2, mark: 'data-card-unfold' })
    assert.deepEqual(calls, [
      { keyframes: { transform: ['translate(100px, 20px)', 'translate(0px, 0px)'] }, duration: OPEN_MOVE.duration, pseudo: undefined },
      { keyframes: { clipPath: ['inset(1px)', 'inset(0px)'] }, duration: OPEN_SIZE.duration, pseudo: '::before' },
    ])
    assert.ok(node.attrs.has('data-card-unfold'))
    assert.equal(played, 0, 'paused on the first pose while the mount paints')
    frames.shift()!(0)
    frames.shift()!(16)
    assert.equal(played, 2)
    finish[1]!()
    assert.equal(cancelled, 0, 'the end pose waits for every step')
    finish[0]!()
    assert.equal(await motion.finished, true)
    assert.equal(node.style.transform, 'translate(0px, 0px)')
    assert.equal(node.style.clipPath, undefined, 'the panel clip lives on ::before, never inline on the card')
    assert.equal(cancelled, 2)
    motion.clear()
    assert.equal(node.style.transform, undefined)
    assert.equal(node.style.willChange, undefined)
    assert.equal(node.attrs.has('data-card-unfold'), false)
  })

  it('stop cancels, clears inline styles and reports an unfinished motion', async () => {
    globals.window = { matchMedia: () => ({ matches: false }) }
    let cancelled = 0
    cardMotionRef.current = () => ({ play() {}, cancel() { cancelled += 1 }, onFinish() {} })
    let node = fakeNode()
    let motion = startCardMotion([{ node, from: { transform: 'translate(0px, 0px)' }, to: { transform: 'translateY(100%)' }, timing: CLOSE_SIZE }])
    motion.stop()
    assert.equal(cancelled, 1)
    assert.equal(await motion.finished, false)
    assert.equal(node.style.transform, undefined)
  })

  it('jumps to the end pose under reduced motion', async () => {
    globals.window = { matchMedia: () => ({ matches: true }) }
    cardMotionRef.current = () => { throw new Error('no animation under reduced motion') }
    let node = fakeNode()
    let motion = startCardMotion([{ node, from: { opacity: 1 }, to: { opacity: 0 }, timing: CLOSE_SIZE }])
    assert.equal(await motion.finished, true)
    assert.equal(node.style.opacity, '0')
  })
})
