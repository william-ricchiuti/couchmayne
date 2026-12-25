/// <reference types="node" />
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { ScheduleDoc } from '@couchmayne/schedule'
import { channelIdentity } from './channels'

const { channels } = JSON.parse(
  readFileSync(new URL('../public/data/channels.json', import.meta.url), 'utf8'),
) as ScheduleDoc

// The dark ink printed on every badge (--ink in styles.css).
const INK = '#0a0516'

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

describe('channelIdentity', () => {
  it('gives every channel in the lineup its own letters', () => {
    const seen = new Map<string, string>()
    for (const c of channels) {
      const { mono } = channelIdentity(c)
      assert.equal(seen.get(mono), undefined, `${mono} is used by ${seen.get(mono)} and ${c.id}`)
      seen.set(mono, c.id)
    }
  })

  it('keeps the letters readable on every badge colour', () => {
    const extras = Array.from({ length: 10 }, (_, i) => ({ id: `new-${i}`, name: 'New', number: i }))
    for (const c of [...channels, ...extras]) {
      const { color } = channelIdentity(c)
      const ratio = (luminance(color) + 0.05) / (luminance(INK) + 0.05)
      assert.ok(ratio >= 4.5, `${c.id} ${color} is only ${ratio.toFixed(2)}:1`)
    }
  })

  it('never gives neighbours in the list the same colour', () => {
    channels.slice(1).forEach((c, i) => {
      assert.notEqual(channelIdentity(c).color, channelIdentity(channels[i]).color, c.id)
    })
  })

  it('copes with a channel it has never heard of', () => {
    assert.equal(channelIdentity({ id: 'x', name: 'Night Flights', number: 77 }).mono, 'NF')
    assert.equal(channelIdentity({ id: 'y', name: 'Weather', number: 78 }).mono, 'WE')
  })
})
