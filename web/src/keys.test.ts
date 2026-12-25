/// <reference types="node" />
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import assert from 'node:assert/strict'
import { createDial, createRepeatLimit, isTextField, keyAction, nearest, readDial, surf } from './keys'
import type { DialFace } from './keys'

const press = (key: string, more: Record<string, unknown> = {}) =>
  keyAction({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: { tagName: 'BODY' }, ...more })

describe('keyAction', () => {
  it('maps the remote-control keys', () => {
    assert.deepEqual(press('7'), { type: 'digit', digit: '7' })
    for (const key of ['ArrowUp', 'PageUp', 'ChannelUp']) assert.deepEqual(press(key), { type: 'surf', step: -1 })
    for (const key of ['ArrowDown', 'PageDown', 'ChannelDown']) assert.deepEqual(press(key), { type: 'surf', step: 1 })
    assert.deepEqual(press('f'), { type: 'favorite' })
    assert.deepEqual(press('/'), { type: 'search' })
    assert.equal(press('x'), null)
    assert.equal(press('constructor'), null)
  })

  it('leaves browser shortcuts alone', () => {
    for (const mod of ['ctrlKey', 'metaKey', 'altKey']) {
      assert.equal(press('3', { [mod]: true }), null)
      assert.equal(press('f', { [mod]: true }), null)
      assert.equal(press('ArrowDown', { [mod]: true }), null)
    }
    assert.equal(press('ArrowDown', { shiftKey: true }), null)
    assert.deepEqual(press('/', { shiftKey: true }), { type: 'search' })
  })

  it('is quiet while typing, except for Escape', () => {
    const target = { tagName: 'INPUT', type: 'text' }
    assert.equal(press('7', { target }), null)
    assert.equal(press('f', { target }), null)
    assert.equal(press('ArrowDown', { target }), null)
    assert.deepEqual(press('Escape', { target }), { type: 'escape' })
  })

  it('leaves keys to an input method that is picking words', () => {
    for (const target of [{ tagName: 'INPUT', type: 'text' }, { tagName: 'BODY' }]) {
      assert.equal(press('Escape', { target, isComposing: true }), null)
      assert.equal(press('Escape', { target, keyCode: 229 }), null)
    }
    assert.deepEqual(press('Escape', { isComposing: false, keyCode: 27 }), { type: 'escape' })
  })

  it('works with a checkbox or button focused', () => {
    assert.deepEqual(press('7', { target: { tagName: 'INPUT', type: 'checkbox' } }), { type: 'digit', digit: '7' })
    assert.deepEqual(press('f', { target: { tagName: 'BUTTON', type: 'submit' } }), { type: 'favorite' })
  })

  it("leaves the arrows to the video's own controls", () => {
    const target = { tagName: 'VIDEO' }
    assert.equal(press('ArrowUp', { target }), null)
    assert.deepEqual(press('PageUp', { target }), { type: 'surf', step: -1 })
    assert.deepEqual(press('7', { target }), { type: 'digit', digit: '7' })
  })
})

describe('isTextField', () => {
  it('knows what can be typed into', () => {
    assert.equal(isTextField({ tagName: 'INPUT', type: 'search' }), true)
    assert.equal(isTextField({ tagName: 'TEXTAREA' }), true)
    assert.equal(isTextField({ tagName: 'DIV', isContentEditable: true }), true)
    assert.equal(isTextField({ tagName: 'INPUT', type: 'checkbox' }), false)
    assert.equal(isTextField(null), false)
  })
})

describe('createRepeatLimit', () => {
  it('slows a held key to about three a second but never a tap', () => {
    const allow = createRepeatLimit()
    assert.equal(allow(false, 0), true)
    // A keyboard repeats about every 33ms.
    let held = 0
    for (let t = 33; t <= 2000; t += 33) if (allow(true, t)) held++
    assert.ok(held >= 5 && held <= 6, `${held} in two seconds`)
    assert.equal(allow(false, 2010), true)
    assert.equal(allow(false, 2020), true)
  })
})

describe('surf', () => {
  const list = [2, 3, 9, 20].map((number) => ({ id: `c${number}`, number }))
  const go = (tuned: number, step: -1 | 1) => surf(list, { id: `c${tuned}`, number: tuned }, step)?.number

  it('moves one row and wraps round both ends', () => {
    assert.equal(go(3, 1), 9)
    assert.equal(go(3, -1), 2)
    assert.equal(go(20, 1), 2)
    assert.equal(go(2, -1), 20)
  })
  it('carries on from the nearest number when the tuned channel is not listed', () => {
    assert.equal(go(5, 1), 9)
    assert.equal(go(5, -1), 3)
    assert.equal(go(41, 1), 2)
    assert.equal(go(1, -1), 20)
  })
  it('copes with an empty list and nothing tuned', () => {
    assert.equal(surf([], null, 1), null)
    assert.equal(surf(list, null, 1), list[0])
  })
})

const NUMBERS = Array.from({ length: 40 }, (_, i) => i + 2)

describe('readDial', () => {
  it('can reach every channel', () => {
    for (const n of NUMBERS) {
      const typed = String(n)
      if (typed.length === 2) assert.deepEqual(readDial(typed[0], NUMBERS), { type: 'wait' })
      assert.deepEqual(readDial(typed, NUMBERS, true), { type: 'tune', number: n })
      assert.deepEqual(readDial(typed.padStart(2, '0'), NUMBERS), { type: 'tune', number: n })
    }
  })
  it('does not wait when no longer number is possible', () => {
    assert.deepEqual(readDial('7', NUMBERS), { type: 'tune', number: 7 })
    assert.deepEqual(readDial('2', [2, 3, 4]), { type: 'tune', number: 2 })
  })
  it('knows a number that is not a channel', () => {
    assert.deepEqual(readDial('42', NUMBERS), { type: 'unknown' })
    assert.deepEqual(readDial('1', NUMBERS), { type: 'wait' })
    assert.deepEqual(readDial('1', NUMBERS, true), { type: 'unknown' })
    assert.deepEqual(readDial('0', NUMBERS), { type: 'wait' })
    assert.deepEqual(readDial('00', NUMBERS), { type: 'unknown' })
  })
  it('waits for the second digit of a wrong number', () => {
    const few = [2, 3, 5, 12]
    assert.deepEqual(readDial('4', few), { type: 'wait' })
    assert.deepEqual(readDial('43', few), { type: 'unknown' })
    assert.deepEqual(readDial('4', few, true), { type: 'unknown' })
    assert.deepEqual(readDial('5', few), { type: 'tune', number: 5 })
  })
})

describe('createDial', () => {
  let tuned: number[] = []
  let face: DialFace | null = null
  const make = () =>
    createDial({ numbers: () => NUMBERS, onTune: (n) => tuned.push(n), onFace: (f) => (face = f) })

  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout'] })
    tuned = []
    face = null
  })
  afterEach(() => mock.timers.reset())

  it('shows the digits, waits for the second, then clears', () => {
    const dial = make()
    dial.digit('2')
    assert.deepEqual([tuned, face], [[], { text: '2-', unknown: false }])
    dial.digit('9')
    assert.deepEqual([tuned, face], [[29], { text: '29', unknown: false }])
    mock.timers.tick(2000)
    assert.equal(face, null)
  })

  it('tunes a single digit after a moment, or at once with Enter', () => {
    const dial = make()
    dial.digit('3')
    mock.timers.tick(1100)
    assert.deepEqual(tuned, [])
    mock.timers.tick(200)
    assert.deepEqual(tuned, [3])
    dial.digit('4')
    assert.equal(dial.enter(), true)
    assert.deepEqual(tuned, [3, 4])
  })

  it('takes an Enter pressed out of habit after a number that tuned itself', () => {
    const dial = make()
    assert.equal(dial.enter(), false)
    dial.digit('1')
    dial.digit('4')
    assert.equal(dial.enter(), true)
    assert.deepEqual(tuned, [14])
    mock.timers.tick(2000)
    assert.equal(dial.enter(), false)
    dial.digit('9')
    dial.clear()
    assert.equal(dial.enter(), false)
  })

  it('says so when there is no such channel, and starts afresh', () => {
    const dial = make()
    dial.digit('4')
    dial.digit('5')
    assert.deepEqual([tuned, face], [[], { text: '45', unknown: true }])
    dial.digit('9')
    assert.deepEqual([tuned, face], [[9], { text: '9', unknown: false }])
  })

  it('forgets a half-typed number when cleared', () => {
    const dial = make()
    dial.digit('2')
    dial.clear()
    mock.timers.tick(5000)
    assert.deepEqual([tuned, face], [[], null])
  })
})

describe('nearest', () => {
  const list = [2, 5, 9, 14].map((number) => ({ id: String(number), number }))
  it('is the closest number, the lower one when it is a tie', () => {
    const to = (n: number) => nearest(list, n)?.number
    assert.deepEqual([0, 5, 7, 8, 13, 99].map(to), [2, 5, 5, 9, 14, 14])
    assert.equal(nearest([], 5), null)
  })
})
