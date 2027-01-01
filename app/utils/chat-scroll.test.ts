import assert from 'node:assert/strict'
import { describe, it, mock } from 'node:test'

import {
  CHAT_BOTTOM_THRESHOLD_PX,
  createFollowScrollScheduler,
  distanceFromBottom,
  followAfterScroll,
  isNearBottom,
  PROGRAMMATIC_SCROLL_GRACE_MS,
  shouldEvaluateScroll,
  resizeAction,
  scrollFabVisible,
  anchorScrollTop,
  followingAfterResize,
  restorePlan,
  scaledAnchorOffset,
  surfaceOf,
} from './chat-scroll.ts'

function fakeScroller(partial: {
  scrollHeight: number
  scrollTop: number
  clientHeight: number
}) {
  return partial
}

describe('chat-scroll', () => {
  it('distanceFromBottom is scrollHeight - scrollTop - clientHeight', () => {
    assert.equal(
      distanceFromBottom(fakeScroller({ scrollHeight: 5000, scrollTop: 4200, clientHeight: 800 })),
      0,
    )
    assert.equal(
      distanceFromBottom(fakeScroller({ scrollHeight: 5000, scrollTop: 4000, clientHeight: 800 })),
      200,
    )
  })

  it('isNearBottom uses the 80px threshold inclusive', () => {
    assert.equal(CHAT_BOTTOM_THRESHOLD_PX, 80)
    assert.equal(
      isNearBottom(fakeScroller({ scrollHeight: 1000, scrollTop: 120, clientHeight: 800 })),
      true,
    )
    assert.equal(
      isNearBottom(fakeScroller({ scrollHeight: 1000, scrollTop: 119, clientHeight: 800 })),
      false,
    )
    assert.equal(
      isNearBottom(fakeScroller({ scrollHeight: 1000, scrollTop: 200, clientHeight: 800 })),
      true,
    )
  })

  it('follow scheduler coalesces to one scroll per frame', async () => {
    let scrolls = 0
    let el = { tag: 'scroller' } as unknown as HTMLElement
    let follow = true
    let scheduled: FrameRequestCallback[] = []

    let prevRaf = globalThis.requestAnimationFrame
    let prevCancel = globalThis.cancelAnimationFrame
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      scheduled.push(cb)
      return scheduled.length
    }) as typeof requestAnimationFrame
    globalThis.cancelAnimationFrame = ((id: number) => {
      scheduled[id - 1] = () => {}
    }) as typeof cancelAnimationFrame

    try {
      let { schedule, cancel } = createFollowScrollScheduler({
        getEl: () => el,
        shouldFollow: () => follow,
        scrollToBottom: () => {
          scrolls += 1
        },
      })

      schedule()
      schedule()
      schedule()
      assert.equal(scheduled.length, 1)
      scheduled[0](0)
      assert.equal(scrolls, 1)

      follow = false
      schedule()
      scheduled[1](0)
      assert.equal(scrolls, 1)

      follow = true
      schedule()
      cancel()
      // cancelled frame should not scroll
      assert.equal(scrolls, 1)
    } finally {
      globalThis.requestAnimationFrame = prevRaf
      globalThis.cancelAnimationFrame = prevCancel
    }
  })

  it('shouldEvaluateScroll skips our downward tweens, always honors user scroll-up', () => {
    // Ours: downward movement inside the programmatic window — ignore (CV-2).
    assert.equal(
      shouldEvaluateScroll({ top: 500, lastTop: 400, isProgrammaticScroll: true }),
      false,
    )
    // User scroll-up mid-tween — always evaluated so follow can pause (CV-3).
    assert.equal(
      shouldEvaluateScroll({ top: 300, lastTop: 400, isProgrammaticScroll: true }),
      true,
    )
    // No tween running — every scroll is fair game.
    assert.equal(
      shouldEvaluateScroll({ top: 500, lastTop: 400, isProgrammaticScroll: false }),
      true,
    )
    // First event before any position is known.
    assert.equal(
      shouldEvaluateScroll({ top: 400, lastTop: null, isProgrammaticScroll: false }),
      true,
    )
  })

  it('scheduler marks programmatic scrolls; grace expires; followNow jumps regardless of follow', () => {
    let scrolls = 0
    let el = { tag: 'scroller' } as unknown as HTMLElement
    let follow = true
    let scheduled: FrameRequestCallback[] = []

    let prevRaf = globalThis.requestAnimationFrame
    let prevCancel = globalThis.cancelAnimationFrame
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      scheduled.push(cb)
      return scheduled.length
    }) as typeof requestAnimationFrame
    globalThis.cancelAnimationFrame = ((id: number) => {
      scheduled[id - 1] = () => {}
    }) as typeof cancelAnimationFrame

    mock.timers.enable({ apis: ['Date'] })
    try {
      mock.timers.setTime(1_000_000)

      let s = createFollowScrollScheduler({
        getEl: () => el,
        shouldFollow: () => follow,
        scrollToBottom: () => {
          scrolls += 1
        },
      })

      assert.equal(s.isProgrammaticScroll(), false, 'no scroll yet')

      s.schedule()
      scheduled[0](0)
      assert.equal(scrolls, 1)
      assert.equal(s.isProgrammaticScroll(), true, 'programmatic scroll opens grace window')

      mock.timers.tick(PROGRAMMATIC_SCROLL_GRACE_MS + 1)
      assert.equal(s.isProgrammaticScroll(), false, 'grace window expires')

      follow = false
      s.followNow()
      assert.equal(scrolls, 2, 'followNow jumps regardless of shouldFollow')
      assert.equal(s.isProgrammaticScroll(), true, 'followNow is also programmatic')
    } finally {
      mock.timers.reset()
      globalThis.requestAnimationFrame = prevRaf
      globalThis.cancelAnimationFrame = prevCancel
    }
  })

  it('followAfterScroll pauses on any user scroll-up, even a few pixels inside the bottom band', () => {
    // Smooth wheel scrolling moves a few px per frame; judging by distance kept follow on.
    assert.equal(followAfterScroll({ top: 995, lastTop: 1000, distance: 5, isProgrammaticScroll: false }), false)
    assert.equal(followAfterScroll({ top: 995, lastTop: 1000, distance: 5, isProgrammaticScroll: true }), false)
    // The thread got shorter and the browser clamped scrollTop: still at the bottom, keep following.
    assert.equal(followAfterScroll({ top: 940, lastTop: 1000, distance: 0, isProgrammaticScroll: false }), null)
    // Our downward glide is ignored; a user scroll down resumes follow only near the bottom.
    assert.equal(followAfterScroll({ top: 1100, lastTop: 1000, distance: 300, isProgrammaticScroll: true }), null)
    assert.equal(followAfterScroll({ top: 1100, lastTop: 1000, distance: 300, isProgrammaticScroll: false }), false)
    assert.equal(followAfterScroll({ top: 1300, lastTop: 1100, distance: 80, isProgrammaticScroll: false }), true)
    assert.equal(followAfterScroll({ top: 10, lastTop: null, distance: 0, isProgrammaticScroll: false }), true)
  })

  it('a glide longer than the grace window stays programmatic until it ends', () => {
    let modes: string[] = []
    mock.timers.enable({ apis: ['Date'] })
    try {
      mock.timers.setTime(2_000_000)
      let s = createFollowScrollScheduler({
        getEl: () => ({}) as HTMLElement,
        shouldFollow: () => true,
        scrollToBottom: (_el, mode) => { modes.push(mode); return mode === 'jump' ? 800 : 200 },
      })
      s.followNow()
      assert.deepEqual(modes, ['jump'])
      mock.timers.tick(PROGRAMMATIC_SCROLL_GRACE_MS + 1)
      assert.equal(s.isProgrammaticScroll(), true, 'an 800ms glide must not be judged as user scroll at 300ms')
      mock.timers.tick(600)
      assert.equal(s.isProgrammaticScroll(), false)
    } finally {
      mock.timers.reset()
    }
  })

  it('scrollFabVisible needs more than 80px and at least one message', () => {
    assert.equal(scrollFabVisible(80, 3), false)
    assert.equal(scrollFabVisible(81, 3), true)
    assert.equal(scrollFabVisible(81, 0), false)
  })

  it('resizeAction ignores a hidden region, pins on height change, follows growth, else syncs', () => {
    let base = { clientHeight: 768, prevClientHeight: 768, contentGrew: false, following: true }
    assert.equal(resizeAction({ ...base, clientHeight: 0, contentGrew: true }), 'ignore')
    assert.equal(resizeAction({ ...base, clientHeight: 411 }), 'pin')
    assert.equal(resizeAction({ ...base, prevClientHeight: 0, contentGrew: true }), 'pin')
    assert.equal(resizeAction({ ...base, contentGrew: true, rewrapped: true }), 'pin')
    assert.equal(resizeAction({ ...base, rewrapped: true, following: false }), 'sync')
    assert.equal(resizeAction({ ...base, contentGrew: true }), 'follow')
    assert.equal(resizeAction(base), 'sync')
    assert.equal(resizeAction({ ...base, clientHeight: 411, contentGrew: true, following: false }), 'sync')
  })

  it('a busy glide keeps late scroll events programmatic after the grace window', () => {
    let busy = true
    mock.timers.enable({ apis: ['Date'] })
    try {
      mock.timers.setTime(3_000_000)
      let s = createFollowScrollScheduler({
        getEl: () => ({}) as HTMLElement,
        shouldFollow: () => true,
        scrollToBottom: () => 200,
        isBusy: () => busy,
      })
      let lateFrame = () => followAfterScroll({
        top: 900, lastTop: 600, distance: 312, isProgrammaticScroll: s.isProgrammaticScroll(),
      })
      s.followNow()
      mock.timers.tick(PROGRAMMATIC_SCROLL_GRACE_MS + 1)
      assert.equal(lateFrame(), null, 'our own late frame must not pause follow')
      busy = false
      assert.equal(lateFrame(), false, 'once the glide ends the same event is the user')
    } finally {
      mock.timers.reset()
    }
  })

  it('pinNow drops a scheduled follow and pins once', () => {
    let frames = new Map<number, FrameRequestCallback>()
    let prevRaf = globalThis.requestAnimationFrame
    let prevCancel = globalThis.cancelAnimationFrame
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      frames.set(frames.size + 1, cb)
      return frames.size
    }) as typeof requestAnimationFrame
    globalThis.cancelAnimationFrame = ((id: number) => { frames.delete(id) }) as typeof cancelAnimationFrame
    try {
      let glides = 0
      let pins = 0
      let s = createFollowScrollScheduler({
        getEl: () => ({}) as HTMLElement,
        shouldFollow: () => true,
        scrollToBottom: () => { glides += 1 },
        pinToBottom: () => { pins += 1 },
      })
      s.schedule()
      s.pinNow()
      for (let frame of frames.values()) frame(0)
      assert.deepEqual({ glides, pins }, { glides: 0, pins: 1 })
      assert.equal(s.isProgrammaticScroll(), true, 'the pin fires a scroll event of its own')
    } finally {
      globalThis.requestAnimationFrame = prevRaf
      globalThis.cancelAnimationFrame = prevCancel
    }
  })

  it('surfaceOf groups the five reviewer modes', () => {
    assert.deepEqual(
      (['none', 'split', 'full-chat', 'sheet-chat', 'full'] as const).map(surfaceOf),
      ['page', 'page', 'floating', 'floating', null],
    )
  })

  it('restorePlan pins unless a paused snapshot still has its message', () => {
    let anchor = { localId: 'm3', offset: -40, height: 120 }
    assert.equal(restorePlan(undefined, true).kind, 'pin')
    assert.equal(restorePlan({ following: true, anchor }, true).kind, 'pin')
    assert.equal(restorePlan({ following: false, anchor }, false).kind, 'pin')
    assert.equal(restorePlan({ following: false, anchor }, true).kind, 'anchor')
  })

  it('anchorScrollTop moves a row back to its saved offset', () => {
    // The row sits 300px below the content top and belongs 40px above it.
    assert.equal(anchorScrollTop(1000, 362, 62, -40), 1340)
  })

  it('scaledAnchorOffset scales only inside a message with a known height', () => {
    assert.equal(scaledAnchorOffset({ offset: -60, height: 120 }, 60), -30)
    assert.equal(scaledAnchorOffset({ offset: 16, height: 120 }, 60), 16)
    assert.equal(scaledAnchorOffset({ offset: -60, height: 0 }, 60), -60)
  })

  it('followingAfterResize turns follow on at the bottom and never off', () => {
    assert.equal(followingAfterResize(false, 2), true)
    assert.equal(followingAfterResize(false, 3), false)
    assert.equal(followingAfterResize(true, 400), true)
  })

  it('placeNow drops a scheduled follow, places once and counts as programmatic', () => {
    let frames = new Map<number, FrameRequestCallback>()
    let prevRaf = globalThis.requestAnimationFrame
    let prevCancel = globalThis.cancelAnimationFrame
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => { frames.set(1, cb); return 1 }) as typeof requestAnimationFrame
    globalThis.cancelAnimationFrame = ((id: number) => { frames.delete(id) }) as typeof cancelAnimationFrame
    try {
      let region = {} as HTMLElement
      let glides = 0
      let placed: HTMLElement[] = []
      let s = createFollowScrollScheduler({
        getEl: () => region,
        shouldFollow: () => true,
        scrollToBottom: () => { glides += 1 },
      })
      s.schedule()
      assert.equal(s.isProgrammaticScroll(), false)
      s.placeNow((el) => { placed.push(el) })
      for (let frame of frames.values()) frame(0)
      assert.deepEqual({ glides, placed: placed.length, same: placed[0] === region }, { glides: 0, placed: 1, same: true })
      assert.equal(s.isProgrammaticScroll(), true)
    } finally {
      globalThis.requestAnimationFrame = prevRaf
      globalThis.cancelAnimationFrame = prevCancel
    }
  })
})
