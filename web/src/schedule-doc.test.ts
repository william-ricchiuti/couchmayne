/// <reference types="node" />
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import assert from 'node:assert/strict'
import type { ScheduleDoc } from '@couchmayne/schedule'
import { loadSchedule, REFRESH_MS, RETRY_MS, watchSchedule, withJitter } from './schedule-doc'

function doc(generatedAt: string): ScheduleDoc {
  return {
    schema: 1,
    generatedAt,
    epoch: 1_700_000_000,
    channels: [
      {
        id: 'c',
        name: 'C',
        number: 1,
        tier: 'clean',
        items: [{ kind: 'video', id: 'a', title: 'A', durationSec: 60, tier: 'clean' }],
      },
    ],
  }
}
const answer = (body: unknown, ok = true) =>
  (async () => ({ ok, status: ok ? 200 : 503, json: async () => body })) as unknown as typeof fetch

describe('loadSchedule', () => {
  it('returns a good schedule', async () => {
    assert.equal((await loadSchedule(answer(doc('one')))).generatedAt, 'one')
  })
  it('refuses errors, other JSON and a schedule with no channels', async () => {
    await assert.rejects(loadSchedule(answer(doc('one'), false)), /503/)
    await assert.rejects(loadSchedule(answer({ hello: 1 })))
    await assert.rejects(loadSchedule(answer(null)))
    await assert.rejects(loadSchedule(answer({ ...doc('one'), channels: [] })))
  })
})

describe('withJitter', () => {
  it('spreads the wait over the next fifth', () => {
    assert.equal(withJitter(1000, 0), 1000)
    assert.equal(withJitter(1000, 0.5), 1100)
  })
})

describe('watchSchedule', () => {
  let next: () => Promise<ScheduleDoc>
  let loads = 0
  let got: string[] = []
  let errors: string[] = []
  const settle = () => new Promise<void>((r) => setImmediate(r))
  const start = () =>
    watchSchedule({
      load: () => {
        loads++
        return next()
      },
      onDoc: (d) => got.push(d.generatedAt),
      onError: (m) => errors.push(m),
    })

  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_700_000_000_000 })
    loads = 0
    got = []
    errors = []
    next = async () => doc('one')
  })
  afterEach(() => mock.timers.reset())

  it('picks up a new schedule about every half hour, and only a new one', async () => {
    const w = start()
    await settle()
    mock.timers.tick(REFRESH_MS * 1.2)
    await settle()
    assert.equal(loads, 2)
    assert.deepEqual(got, ['one'])
    next = async () => doc('two')
    mock.timers.tick(REFRESH_MS * 1.2)
    await settle()
    assert.deepEqual(got, ['one', 'two'])
    w.stop()
  })

  it('keeps the old schedule when a refresh fails, then recovers', async () => {
    const w = start()
    await settle()
    next = async () => {
      throw new Error('offline')
    }
    mock.timers.tick(REFRESH_MS * 1.2)
    await settle()
    assert.deepEqual([got, errors], [['one'], []])
    next = async () => doc('two')
    mock.timers.tick(REFRESH_MS * 1.2)
    await settle()
    assert.deepEqual(got, ['one', 'two'])
    w.stop()
  })

  it('reports a failed first load, and tries again by button or by itself', async () => {
    next = async () => {
      throw new Error('offline')
    }
    const w = start()
    await settle()
    assert.deepEqual(errors, ['offline'])
    w.retry()
    await settle()
    assert.equal(loads, 2)
    next = async () => doc('one')
    mock.timers.tick(RETRY_MS * 1.2)
    await settle()
    assert.deepEqual(got, ['one'])
    w.stop()
  })

  it('looks when the tab comes back only if it has been a while', async () => {
    const w = start()
    await settle()
    w.wake()
    await settle()
    assert.equal(loads, 1)
    // The clock jumps without the timer firing, as after a night asleep.
    mock.timers.setTime(1_700_000_000_000 + 5 * REFRESH_MS)
    w.wake()
    w.wake()
    await settle()
    assert.equal(loads, 2)
    w.stop()
    mock.timers.tick(5 * REFRESH_MS)
    await settle()
    assert.equal(loads, 2)
  })
})
