/// <reference types="node" />
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import assert from 'node:assert/strict'
import type { Channel, ScheduleItem } from '@couchmayne/schedule'
import { airingAt } from './playback'
import { createPlayerControl, type PlayerControl, type PlayerStatus } from './player-control'
import { parseVolume, rememberVolume } from './player-volume'

const EPOCH = 1_700_000_000

/** Just enough of a <video>: it plays by the clock and fires events as tasks. */
class FakeVideo extends EventTarget {
  loads: { url: string; at: number }[] = []
  plays = 0
  paused = true
  ended = false
  duration = NaN
  /** Seconds to metadata; null never answers; 'dead' errors. */
  answer: number | null | 'dead' = 0.2
  length = 1e6
  refuse = false
  frozen = false
  #src: string | null = null
  #pos = 0
  #last = 0
  #rejects: ((e: Error) => void)[] = []
  #tasks = new Set<ReturnType<typeof setTimeout>>()

  #advance() {
    const now = Date.now()
    const running = !this.paused && !this.frozen && !this.ended && this.duration > 0
    if (running) this.#pos = Math.min(this.duration, this.#pos + (now - this.#last) / 1000)
    this.#last = now
  }
  #later(sec: number, fn: () => void) {
    const t = setTimeout(() => {
      this.#tasks.delete(t)
      fn()
    }, sec * 1000)
    this.#tasks.add(t)
  }
  emit(name: string) {
    this.#later(0, () => this.dispatchEvent(new Event(name)))
  }
  #abort() {
    for (const r of this.#rejects.splice(0)) r(Object.assign(new Error(), { name: 'AbortError' }))
  }
  set src(v: string) { this.#src = v }
  hasAttribute() { return this.#src !== null }
  removeAttribute() { this.#src = null }
  get currentTime() {
    this.#advance()
    return this.#pos
  }
  set currentTime(v: number) {
    this.#advance()
    this.#pos = v
    this.ended = false
    this.emit('seeking')
  }
  load() {
    for (const t of this.#tasks) clearTimeout(t)
    this.#tasks.clear()
    this.#abort()
    Object.assign(this, { paused: true, ended: false, duration: NaN, frozen: false })
    this.#pos = 0
    if (this.#src === null) return
    this.loads.push({ url: this.#src, at: Date.now() })
    if (this.answer === null) return
    this.#later(this.answer === 'dead' ? 0.2 : this.answer, () => {
      if (this.answer === 'dead') return void this.dispatchEvent(new Event('error'))
      this.#advance()
      this.duration = this.length
      this.dispatchEvent(new Event('loadedmetadata'))
      if (!this.paused) this.emit('playing')
    })
  }
  play() {
    if (this.refuse) return Promise.reject(Object.assign(new Error(), { name: 'NotAllowedError' }))
    this.#advance()
    this.plays++
    if (this.paused) {
      this.paused = false
      this.emit('play')
      if (this.duration > 0) this.emit('playing')
    }
    return new Promise<void>((_, reject) => this.#rejects.push(reject))
  }
  pause() {
    if (this.paused) return
    this.#advance()
    this.paused = true
    this.#abort()
    this.emit('pause')
  }
  /** The clock moved on without it. */
  wake() {
    this.#last = Date.now()
  }
  end() {
    this.#advance()
    this.#pos = this.duration
    this.ended = this.paused = true
    this.emit('pause')
    this.emit('ended')
  }
}

const film = (id: string, durationSec = 3600): ScheduleItem => ({
  kind: 'video', id, title: id, durationSec, tier: 'clean', mp4Url: id,
})
const rest: ScheduleItem = { kind: 'break', id: 'br', title: 'SHORT BREAK', durationSec: 30, tier: 'clean' }
const ch = (id: string, ...items: ScheduleItem[]): Channel => ({ id, name: id, number: 2, tier: 'clean', items })

describe('player control', () => {
  let v: FakeVideo
  let page: EventTarget & { hidden: boolean }
  let network: EventTarget
  let control: PlayerControl
  let status: PlayerStatus
  let seen: string[] = []
  let tuned = ''

  beforeEach(() => {
    mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: (EPOCH + 100) * 1000 })
    v = new FakeVideo()
    page = Object.assign(new EventTarget(), { hidden: false })
    network = new EventTarget()
    status = { phase: 'idle', badge: 'none' }
    seen = []
    tuned = ''
    control = createPlayerControl(v as unknown as HTMLVideoElement, { page, network }, (s) => {
      status = s
      seen.push(s.phase)
    })
  })
  afterEach(() => {
    control.destroy()
    mock.timers.reset()
  })

  /** Let the clock run, tuning on each new airing as the app does. */
  async function watch(channel: Channel, sec: number) {
    for (let i = 0; i <= sec * 10; i++) {
      const a = airingAt(channel, EPOCH, Math.floor(Date.now() / 1000))
      if (a.key !== tuned) {
        tuned = a.key
        control.tune(a)
      }
      if (i < sec * 10) mock.timers.tick(100)
      await Promise.resolve()
      await Promise.resolve()
    }
  }
  const live = () => Date.now() / 1000 - EPOCH
  const atLive = () => assert.ok(Math.abs(v.currentTime - live()) < 1, `at ${v.currentTime}, live is ${live()}`)
  const hide = (hidden: boolean) => {
    page.hidden = hidden
    page.dispatchEvent(new Event('visibilitychange'))
  }

  for (const answer of [0.2, 1.5, 5, 30]) {
    it(`plays at the live spot when the file takes ${answer}s to answer`, async () => {
      v.answer = answer
      await watch(ch('a', film('A')), answer + 5)
      atLive()
      assert.equal(v.loads.length, 1)
      assert.deepEqual(status, { phase: 'playing', badge: 'live' })
    })
  }

  it('puts a one-programme channel on again when it loops', async () => {
    v.length = 300
    await watch(ch('a', film('A', 300)), 260)
    assert.equal(v.loads.length, 2)
    assert.ok(Math.abs(v.currentTime - 60) < 1)
    assert.equal(status.phase, 'playing')
  })

  it('tries a dead file a few times, spaced out, then waits for the next programme', async () => {
    v.answer = 'dead'
    const c = ch('a', film('A'), film('B'))
    await watch(c, 1)
    assert.deepEqual(status, { phase: 'trouble', badge: 'none' })
    await watch(c, 3000)
    assert.equal(v.loads.length, 4)
    v.answer = 0.2
    await watch(c, 600)
    assert.equal(v.loads.at(-1)?.url, 'B')
    assert.equal(status.phase, 'playing')
  })

  it('tries again when the connection returns', async () => {
    v.answer = 'dead'
    const c = ch('a', film('A'))
    await watch(c, 600)
    v.answer = 0.2
    network.dispatchEvent(new Event('online'))
    await watch(c, 2)
    assert.equal(status.phase, 'playing')
    atLive()
  })

  it('gives a file its full number of tries again after a reconnect', async () => {
    v.answer = 'dead'
    const c = ch('a', film('A', 1e6))
    await watch(c, 600)
    assert.equal(v.loads.length, 4)
    network.dispatchEvent(new Event('online'))
    await watch(c, 600)
    assert.equal(v.loads.length, 8)
  })

  it('gives a file its full number of tries again after a good minute', async () => {
    const c = ch('a', film('A', 1e6))
    for (let i = 0; i < 6; i++) {
      await watch(c, 70)
      v.dispatchEvent(new Event('error'))
      assert.equal(status.phase, 'trouble')
      await watch(c, 6)
      assert.equal(status.phase, 'playing')
    }
  })

  it('shows buffering in a stall, then reloads at the live spot', async () => {
    const c = ch('a', film('A'))
    await watch(c, 10)
    v.frozen = true
    await watch(c, 5)
    assert.equal(status.phase, 'buffering')
    await watch(c, 20)
    assert.equal(v.loads.length, 2)
    assert.equal(status.phase, 'playing')
    atLive()
  })

  it('stops reloading a stream that never moves', async () => {
    v.answer = null
    await watch(ch('a', film('A')), 3000)
    assert.equal(v.loads.length, 4)
    assert.equal(status.phase, 'trouble')
  })

  it('does not blame the stream while the tab has never been looked at', async () => {
    hide(true)
    v.answer = null
    const c = ch('a', film('A'))
    await watch(c, 600)
    assert.equal(v.loads.length, 1)
    assert.equal(status.phase, 'loading')
    hide(false)
    await watch(c, 44)
    assert.equal(v.loads.length, 1)
    await watch(c, 5)
    assert.equal(v.loads.length, 2)
  })

  it('still reloads a stuck programme for someone listening from another tab', async () => {
    const c = ch('a', film('A', 200), film('B'))
    await watch(c, 90)
    hide(true)
    v.answer = null
    await watch(c, 60)
    assert.deepEqual(v.loads.map((l) => l.url), ['A', 'B', 'B'])
  })

  it('goes by the new end when a new schedule changes the length of what is on', async () => {
    v.length = 150
    await watch(ch('a', film('A', 400), film('B')), 48)
    const c = ch('a', film('A', 152), film('B'))
    control.tune(airingAt(c, EPOCH, Math.floor(Date.now() / 1000)))
    assert.equal(v.loads.length, 1)
    assert.equal(status.phase, 'playing')
    v.end()
    await watch(c, 1)
    assert.notEqual(status.phase, 'over')
  })

  it('says the tape is over when the file is shorter than its slot', async () => {
    v.length = 130
    const c = ch('a', film('A'))
    await watch(c, 20)
    v.end()
    await watch(c, 1)
    assert.deepEqual(status, { phase: 'over', badge: 'behind' })
    await watch(c, 60)
    assert.deepEqual(status, { phase: 'over', badge: 'none' })
    // and for someone tuning in after its end
    await watch(ch('b', film('A')), 2)
    assert.equal(status.phase, 'over')
    assert.equal(v.paused, true)
  })

  it('does not flash a card for the last few seconds, and plays the next programme', async () => {
    v.length = 197
    const c = ch('a', film('A', 200), film('B'))
    await watch(c, 97)
    v.end()
    await watch(c, 2)
    assert.equal(status.phase, 'playing')
    await watch(c, 5)
    assert.equal(v.paused, false)
  })

  it('plays the next programme for someone who tuned in after the last frame', async () => {
    await watch(ch('b', film('C')), 17.5)
    v.length = 118
    const c = ch('a', film('A', 120), film('B'))
    await watch(c, 1)
    assert.equal(v.paused, true)
    v.length = 3600
    await watch(c, 5)
    assert.equal(v.loads.at(-1)?.url, 'B')
    assert.deepEqual([v.paused, status.phase], [false, 'playing'])
  })

  it('asks for a press when the browser refuses to start, and then plays live', async () => {
    v.refuse = true
    const c = ch('a', film('A'))
    await watch(c, 300)
    assert.deepEqual(status, { phase: 'blocked', badge: 'none' })
    v.refuse = false
    control.goLive()
    await watch(c, 2)
    assert.deepEqual(status, { phase: 'playing', badge: 'live' })
    atLive()
  })

  it('asks for a press once a dead file comes back, not on top of the trouble card', async () => {
    v.refuse = true
    v.answer = 'dead'
    const c = ch('a', film('A'))
    await watch(c, 10)
    assert.equal(status.phase, 'trouble')
    assert.equal(seen.lastIndexOf('blocked') < seen.indexOf('trouble'), true)
    v.answer = 0.2
    await watch(c, 40)
    assert.equal(status.phase, 'blocked')
  })

  it('does not ask for a press while someone surfs', async () => {
    for (let i = 0; i < 30; i++) {
      await watch(ch(`c${i}`, film(`F${i}`)), 0.1)
    }
    await watch(ch('c29', film('F29')), 2)
    assert.ok(!seen.includes('blocked') && !seen.includes('trouble'))
    assert.equal(status.phase, 'playing')
    atLive()
  })

  it('offers GO LIVE after a pause, and never moves a viewer who chose to be behind', async () => {
    const c = ch('a', film('A'), film('B'))
    await watch(c, 10)
    v.pause()
    await watch(c, 60)
    assert.deepEqual(status, { phase: 'paused', badge: 'behind' })
    assert.ok(!seen.includes('blocked'))
    hide(true)
    hide(false)
    await watch(c, 1)
    assert.equal(v.paused, true)
    v.play().catch(() => {})
    await watch(c, 2)
    assert.deepEqual(status, { phase: 'playing', badge: 'behind' })
    control.startOver()
    await watch(c, 30)
    hide(true)
    hide(false)
    await watch(c, 1)
    assert.ok(Math.abs(v.currentTime - 31) < 1)
    assert.equal(status.badge, 'behind')
    control.goLive()
    await watch(c, 2)
    assert.equal(status.badge, 'live')
    atLive()
  })

  it('cuts to the next programme on time after starting over', async () => {
    const c = ch('a', film('A', 200), film('B'))
    await watch(c, 50)
    control.startOver()
    await watch(c, 60)
    assert.equal(v.loads.at(-1)?.url, 'B')
    assert.deepEqual(status, { phase: 'playing', badge: 'live' })
  })

  it('stays paused into the next programme, but not onto another channel', async () => {
    const c = ch('a', film('A', 200), film('B'))
    await watch(c, 50)
    v.pause()
    await watch(c, 100)
    assert.equal(v.loads.at(-1)?.url, 'B')
    assert.deepEqual([v.paused, status.phase], [true, 'paused'])
    await watch(ch('b', film('C')), 2)
    assert.deepEqual([v.paused, status.phase], [false, 'playing'])
  })

  // Phones may fetch nothing, not even the length, until someone presses play.
  for (const press of ['goLive', 'startOver'] as const) {
    it(`says paused when nothing is fetched while paused, and ${press} still works`, async () => {
      const c = ch('a', film('A', 200), film('B'))
      await watch(c, 5)
      v.pause()
      v.answer = null
      await watch(c, 200)
      assert.equal(v.loads.at(-1)?.url, 'B')
      assert.deepEqual(status, { phase: 'paused', badge: 'behind' })
      control[press]()
      assert.deepEqual([v.paused, status.phase], [false, 'loading'])
      v.duration = 3600
      v.dispatchEvent(new Event('loadedmetadata'))
      v.emit('playing')
      await watch(c, 2)
      assert.deepEqual(status, { phase: 'playing', badge: press === 'goLive' ? 'live' : 'behind' })
    })
  }

  it('drops the power button when the video is started by its own controls before it has loaded', async () => {
    v.refuse = true
    v.answer = null
    const c = ch('a', film('A'))
    await watch(c, 5)
    assert.equal(status.phase, 'blocked')
    v.refuse = false
    v.play().catch(() => {})
    await watch(c, 1)
    assert.equal(status.phase, 'loading')
    v.duration = 3600
    v.dispatchEvent(new Event('loadedmetadata'))
    assert.equal(status.phase, 'loading')
  })

  it('says buffering, not paused, when there is nothing left to play after a long pause', async () => {
    const c = ch('a', film('A'))
    await watch(c, 5)
    v.pause()
    v.dispatchEvent(new Event('waiting'))
    await watch(c, 5)
    assert.equal(status.phase, 'paused')
    v.frozen = true
    v.duration = NaN // so that the fake doesn't claim to be playing
    v.play().catch(() => {})
    v.emit('waiting')
    await watch(c, 1)
    assert.equal(status.phase, 'buffering')
  })

  it('carries on from their own spot when the browser paused a hidden tab', async () => {
    const c = ch('a', film('A'))
    await watch(c, 50)
    control.startOver()
    await watch(c, 10)
    hide(true)
    v.pause()
    await watch(c, 60)
    hide(false)
    await watch(c, 5)
    assert.deepEqual([v.paused, status.phase, status.badge], [false, 'playing', 'behind'])
    assert.ok(Math.abs(v.currentTime - 15) < 1)
  })

  it('returns to live when the browser itself paused a hidden tab', async () => {
    const c = ch('a', film('A'))
    await watch(c, 10)
    hide(true)
    v.pause()
    await watch(c, 60)
    hide(false)
    await watch(c, 2)
    assert.deepEqual(status, { phase: 'playing', badge: 'live' })
    atLive()
  })

  it('catches up after the computer slept', async () => {
    const c = ch('a', film('A'))
    await watch(c, 10)
    const spot = v.currentTime
    mock.timers.setTime(Date.now() + 1_000_000)
    v.wake()
    assert.equal(v.currentTime, spot)
    await watch(c, 3)
    assert.equal(v.loads.length, 1)
    assert.equal(status.badge, 'live')
    atLive()
  })

  it('goes quiet for a break and comes back for the same film', async () => {
    const c = ch('a', film('A', 150), rest, film('A', 300))
    await watch(c, 60)
    assert.equal(v.hasAttribute(), false)
    assert.equal(status.phase, 'idle')
    await watch(c, 25)
    assert.equal(status.phase, 'playing')
    assert.equal(v.loads.length, 2)
  })

  it('leaves nothing running once destroyed', async () => {
    const started = mock.method(globalThis, 'setInterval')
    const stopped = mock.method(globalThis, 'clearInterval')
    const other = createPlayerControl(v as unknown as HTMLVideoElement, { page, network }, () => {})
    other.destroy()
    started.mock.restore()
    stopped.mock.restore()
    assert.equal(started.mock.callCount(), 1)
    assert.ok(stopped.mock.calls.some((c) => c.arguments[0] === started.mock.calls[0].result))
    v.answer = 'dead'
    await watch(ch('a', film('A')), 1)
    control.destroy()
    const loads = v.loads.length
    mock.timers.tick(600_000)
    network.dispatchEvent(new Event('online'))
    assert.equal(v.loads.length, loads)
    assert.equal(v.hasAttribute(), false)
  })
})

describe('parseVolume', () => {
  it('reads what was saved and ignores junk', () => {
    assert.deepEqual(parseVolume('{"level":0.4,"muted":true}'), { level: 0.4, muted: true })
    for (const bad of [null, '', 'x', '{}', '{"level":4}', '{"level":"1"}']) assert.equal(parseVolume(bad), null)
  })
})

describe('rememberVolume', () => {
  it('keeps the volume from one player to the next when storage is blocked', () => {
    const blocked = () => {
      throw new Error('blocked')
    }
    const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: blocked })
    try {
      const tv = () => Object.assign(new EventTarget(), { volume: 1, muted: false }) as unknown as HTMLVideoElement
      const first = tv()
      const forget = rememberVolume(first)
      Object.assign(first, { volume: 0.3, muted: true }).dispatchEvent(new Event('volumechange'))
      forget()
      const second = tv()
      rememberVolume(second)()
      assert.deepEqual([second.volume, second.muted], [0.3, true])
    } finally {
      if (before) Object.defineProperty(globalThis, 'localStorage', before)
      else delete (globalThis as { localStorage?: unknown }).localStorage
    }
  })
})
