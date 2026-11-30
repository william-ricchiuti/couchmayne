import type { Channel } from '@couchmayne/schedule'

interface Identity {
  color: string
  mono: string
}

const PALETTE = [
  '#35c9b8', '#ff9f2e', '#b48cf0', '#4dd0e1', '#7ed957',
  '#ff6b9d', '#ffd23f', '#ff8c1a', '#3a6ee8', '#ff4b5c',
]

// Curated identity for the tentpole/branded channels; everything else
// falls back to a palette color + derived monogram.
const IDENTITIES: Record<string, Identity> = {
  'cartoon-network': { color: '#35c9b8', mono: 'CN' },
  nickelodeon: { color: '#ff9f2e', mono: 'NK' },
  'public-access': { color: '#b48cf0', mono: 'PA' },
  'saturday-morning': { color: '#4dd0e1', mono: 'SM' },
  'creature-features': { color: '#7ed957', mono: 'CF' },
  'trashy-reality': { color: '#ff6b9d', mono: 'TR' },
  'music-videos': { color: '#ff4b5c', mono: 'MV' },
  'looney-tunes': { color: '#ffd23f', mono: 'LT' },
  'twilight-zone': { color: '#3a6ee8', mono: 'TZ' },
  wrestling: { color: '#ff8c1a', mono: 'WR' },
  'food-network': { color: '#7ed957', mono: 'FN' },
  superheroes: { color: '#3a6ee8', mono: 'SH' },
  nasa: { color: '#4dd0e1', mono: 'NA' },
  prelinger: { color: '#ff8c1a', mono: 'PR' },
  christmas: { color: '#ff4b5c', mono: 'XM' },
  halloween: { color: '#ff8c1a', mono: 'HW' },
  'toonami-anime': { color: '#b48cf0', mono: 'AN' },
  'game-shows': { color: '#ffd23f', mono: 'GS' },
  'retro-sports': { color: '#7ed957', mono: 'SP' },
  cooking: { color: '#ff9f2e', mono: 'CK' },
}

function deriveMono(name: string): string {
  const words = name.toUpperCase().split(/[\s\-&/]+/).filter(Boolean)
  if (words.length === 1) return words[0].slice(0, 2)
  return words.slice(0, 2).map((w) => w[0]).join('')
}

export function channelIdentity(channel: Channel, index = channel.number): Identity {
  const curated = IDENTITIES[channel.id]
  if (curated) return curated
  return { color: PALETTE[index % PALETTE.length], mono: deriveMono(channel.name) }
}
