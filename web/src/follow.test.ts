/// <reference types="node" />
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { nearestScroll } from './follow'

// A 400px tall list scrolled to 1000, with a 40px header stuck to its top.
const scroll = (top: number, bottom: number) => nearestScroll(1000, 400, 40, top, bottom)

describe('nearestScroll', () => {
  it('stays put when the row is already in sight', () => {
    assert.equal(scroll(40, 110), 1000)
    assert.equal(scroll(330, 400), 1000)
  })
  it('moves just far enough up, clear of the header', () => {
    assert.equal(scroll(10, 80), 970)
    assert.equal(scroll(-500, -430), 460)
  })
  it('moves just far enough down', () => {
    assert.equal(scroll(350, 420), 1020)
  })
  it('shows the top of a row taller than the list', () => {
    assert.equal(scroll(100, 900), 1060)
  })
})
