/**
 * Unit tests for the thread motion helpers added for the ChatGPT-style layout:
 * `entranceUserBubble` (user-pill entrance preset) and `animateScrollBottom`
 * (nested-thread pin-to-bottom; reduced-motion = instant jump, §5.4).
 *
 * The smooth tween runs through `scrollTweenRef` — framer-motion/dom needs
 * browser rAF, so node tests swap in a fake tween and assert the real
 * contract: numeric from→target plus `onUpdate` driving `el.scrollTop`.
 * Regression guard: framer cannot animate DOM `scrollTop` as a style
 * property, so `animate(el, { scrollTop })` was a silent no-op.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  animateGeneratingDots,
  animateScrollBottom,
  animateScrollFab,
  entranceUserBubble,
  FOLLOW_SCROLL_SECONDS,
  jumpScrollSeconds,
  pinScrollBottom,
  registerSmoothScroller,
  scrollBottomTarget,
  scrollTweenRef,
  setScrollTopSynced,
  smoothScrollerBusy,
  stopScrollBottom,
} from './motion.ts'

describe('entranceUserBubble', () => {
  it('constructs an entrance mixin outside the browser', () => {
    assert.ok(entranceUserBubble())
  })
})

describe('animateScrollBottom', () => {
  it('jumps instantly when prefers-reduced-motion is set', () => {
    ;(globalThis as unknown as Record<string, unknown>).window = {
      matchMedia: () => ({ matches: true }),
    }
    let el = { scrollTop: 0, scrollHeight: 500 } as HTMLElement
    animateScrollBottom(el)
    assert.equal(el.scrollTop, 500)
  })

  it('scrollBottomTarget is the scroll end, not scrollHeight', () => {
    assert.equal(scrollBottomTarget({ scrollHeight: 900, clientHeight: 400 }), 500)
  })

  it('tweens scrollTop to the bottom target and retargets on growth', () => {
    ;(globalThis as unknown as Record<string, unknown>).window = {
      matchMedia: () => ({ matches: false }),
    }
    let saved = scrollTweenRef.current
    let calls: { from: number; to: number; onUpdate: (value: number) => void }[] = []
    let stopped = 0
    scrollTweenRef.current = (from, to, _duration, onUpdate) => {
      calls.push({ from, to, onUpdate })
      return { stop: () => (stopped += 1) }
    }
    try {
      let fake = { scrollTop: 100, scrollHeight: 900, clientHeight: 400 }
      let el = fake as HTMLElement
      animateScrollBottom(el)
      assert.deepEqual({ from: calls[0].from, to: calls[0].to }, { from: 100, to: 500 })
      calls[0].onUpdate(260)
      assert.equal(el.scrollTop, 260, 'onUpdate must drive scrollTop')
      // Thread grew mid-stream: stop the old tween, retarget to the new bottom.
      fake.scrollHeight = 1200
      animateScrollBottom(el)
      assert.equal(stopped, 1, 'previous tween must be stopped on retarget')
      assert.deepEqual({ from: calls[1].from, to: calls[1].to }, { from: 260, to: 800 })
      calls[1].onUpdate(700)
      assert.equal(el.scrollTop, 700)
    } finally {
      scrollTweenRef.current = saved
    }
  })
})

describe('animateScrollFab', () => {
  it('delegates visibility to CSS data-visible — never inline styles', () => {
    ;(globalThis as unknown as Record<string, unknown>).window = {
      matchMedia: () => ({ matches: true }),
    }
    let style: Record<string, string> = {}
    let dataset: Record<string, string> = {}
    let el = { style, dataset } as unknown as HTMLElement
    animateScrollFab(el, true)
    assert.equal(el.dataset.visible, 'true')
    animateScrollFab(el, false)
    assert.equal(el.dataset.visible, 'false')
    assert.equal(
      'opacity' in style || 'pointerEvents' in style,
      false,
      'inline opacity/pointer-events override the CSS data-visible contract',
    )
  })
})

describe('animateGeneratingDots', () => {
  it('leaves dots static under reduced motion', () => {
    ;(globalThis as unknown as Record<string, unknown>).window = {
      matchMedia: () => ({ matches: true }),
    }
    let dot = { style: { opacity: '', transform: '' } } as unknown as HTMLElement
    animateGeneratingDots([dot], true)
    assert.equal(dot.style.opacity, '0.45')
  })
})

describe('animateScrollBottom with a smooth scroller', () => {
  it('hands the glide to the registered engine instead of writing scrollTop beside it', () => {
    ;(globalThis as unknown as Record<string, unknown>).window = { matchMedia: () => ({ matches: false }) }
    let calls: { target: number; duration: number; easing: (t: number) => number }[] = []
    let fake = { scrollTop: 100, scrollHeight: 2900, clientHeight: 400 }
    let el = fake as HTMLElement
    let unregister = registerSmoothScroller(el, { scrollTo: (target, options) => { calls.push({ target, ...options }); options.onComplete?.() }, cancel: () => {}, sync: () => {}, isBusy: () => false })
    let savedTween = scrollTweenRef.current
    scrollTweenRef.current = () => { throw new Error('framer tween must not run beside Lenis') }
    try {
      let completed = 0
      let ms = animateScrollBottom(el, 'jump', () => { completed += 1 })
      assert.equal(completed, 1, 'the engine reports the end of the glide so ↓ can be measured again')
      assert.equal(calls[0]!.target, 2500)
      assert.equal(ms, jumpScrollSeconds(2400) * 1000)
      assert.equal(calls[0]!.easing(1), 1)
      assert.equal(el.scrollTop, 100, 'the engine moves the scroller, not us')
      // Tokens arrive mid-glide: the retarget keeps the glide's remaining time, not the 0.2s follow.
      fake.scrollHeight = 3100
      animateScrollBottom(el, 'follow')
      assert.equal(calls[1]!.target, 2700)
      assert.ok(calls[1]!.duration > FOLLOW_SCROLL_SECONDS, `retarget cut the glide to ${calls[1]!.duration}s`)
      stopScrollBottom(el)
      animateScrollBottom(el, 'follow')
      assert.equal(calls[2]!.duration, FOLLOW_SCROLL_SECONDS)
    } finally {
      unregister()
      scrollTweenRef.current = savedTween
    }
  })

  it('pins in one write, then syncs the engine once', () => {
    let el = { scrollTop: 1212, scrollHeight: 2006, clientHeight: 411 } as HTMLElement
    let syncedAt: number[] = []
    let busy = true
    let unregister = registerSmoothScroller(el, {
      scrollTo: () => { throw new Error('a pin never glides') },
      cancel: () => {},
      sync: () => { syncedAt.push(el.scrollTop) },
      isBusy: () => busy,
    })
    try {
      pinScrollBottom(el)
      assert.equal(el.scrollTop, 1595)
      assert.deepEqual(syncedAt, [1595])
      setScrollTopSynced(el, 640)
      assert.equal(el.scrollTop, 640)
      assert.deepEqual(syncedAt, [1595, 640])
      assert.equal(smoothScrollerBusy(el), true)
      busy = false
      assert.equal(smoothScrollerBusy(el), false)
    } finally {
      unregister()
    }
    assert.equal(smoothScrollerBusy(el), false, 'no engine, never busy')
  })

  it('jump length grows with distance within 0.35s and 0.9s', () => {
    assert.equal(jumpScrollSeconds(100), 0.35)
    assert.equal(jumpScrollSeconds(1200), 0.5)
    assert.equal(jumpScrollSeconds(50_000), 0.9)
  })

  it('stopScrollBottom stops a running fallback tween so it cannot drag the reader back down', () => {
    ;(globalThis as unknown as Record<string, unknown>).window = { matchMedia: () => ({ matches: false }) }
    let saved = scrollTweenRef.current
    let stopped = 0
    scrollTweenRef.current = () => ({ stop: () => { stopped += 1 } })
    try {
      let el = { scrollTop: 0, scrollHeight: 900, clientHeight: 400 } as HTMLElement
      animateScrollBottom(el)
      stopScrollBottom(el)
      assert.equal(stopped, 1)
    } finally {
      scrollTweenRef.current = saved
    }
  })
})
