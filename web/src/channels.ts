import type { Channel } from '@couchmayne/schedule'

interface Identity {
  color: string
  mono: string
}

const TEAL = '#35c9b8'
const CYAN = '#4dd0e1'
const BLUE = '#5a8bff'
const PURPLE = '#b48cf0'
const PINK = '#ff6b9d'
const RED = '#ff4b5c'
const ORANGE = '#ff8c1a'
const AMBER = '#ff9f2e'
const GOLD = '#ffd23f'
const GREEN = '#7ed957'

const PALETTE = [TEAL, AMBER, PURPLE, CYAN, GREEN, PINK, GOLD, ORANGE, BLUE, RED]

// Every channel in the lineup has its own letters, and no two neighbours in the
// list share a colour. A channel added to the data but not here still gets a
// palette colour and initials taken from its name.
const IDENTITIES: Record<string, Identity> = {
  prelinger: { color: ORANGE, mono: 'PR' },
  'saturday-morning': { color: CYAN, mono: 'SM' },
  'public-access': { color: PURPLE, mono: 'PA' },
  'creature-features': { color: GREEN, mono: 'CF' },
  christmas: { color: RED, mono: 'XM' },
  halloween: { color: ORANGE, mono: 'HW' },
  'classic-cartoons': { color: PINK, mono: 'CC' },
  nasa: { color: CYAN, mono: 'NA' },
  'sci-fi': { color: PURPLE, mono: 'SF' },
  'film-noir': { color: BLUE, mono: 'NR' },
  'comedy-classics': { color: GOLD, mono: 'HA' },
  westerns: { color: AMBER, mono: 'WS' },
  'cult-b': { color: RED, mono: 'CB' },
  'looney-tunes': { color: GOLD, mono: 'LT' },
  'classic-tv': { color: TEAL, mono: 'TV' },
  'game-shows': { color: GOLD, mono: 'GS' },
  'retro-sports': { color: GREEN, mono: 'SP' },
  'late-night': { color: BLUE, mono: 'LN' },
  'toonami-anime': { color: PURPLE, mono: 'AN' },
  nature: { color: GREEN, mono: 'NW' },
  newsreels: { color: AMBER, mono: 'NH' },
  avgeeks: { color: TEAL, mono: 'AV' },
  'local-news': { color: BLUE, mono: 'WX' },
  'vhs-oddities': { color: PINK, mono: 'VH' },
  commercials: { color: GOLD, mono: 'AD' },
  'home-movies': { color: AMBER, mono: 'HM' },
  'government-military': { color: GREEN, mono: 'GM' },
  'early-cgi': { color: CYAN, mono: 'CG' },
  'computer-chronicles': { color: TEAL, mono: 'PC' },
  cooking: { color: AMBER, mono: 'CK' },
  aerobics: { color: PINK, mono: 'AE' },
  travel: { color: CYAN, mono: 'TT' },
  'twilight-zone': { color: BLUE, mono: 'TZ' },
  wrestling: { color: ORANGE, mono: 'WR' },
  'music-videos': { color: RED, mono: 'MV' },
  'food-network': { color: GREEN, mono: 'FN' },
  'cartoon-network': { color: TEAL, mono: 'CN' },
  superheroes: { color: BLUE, mono: 'SH' },
  nickelodeon: { color: AMBER, mono: 'NK' },
  'trashy-reality': { color: PINK, mono: 'TR' },
}

function deriveMono(name: string): string {
  const words = name.toUpperCase().split(/[\s\-&/]+/).filter(Boolean)
  if (words.length === 1) return words[0].slice(0, 2)
  return words.slice(0, 2).map((w) => w[0]).join('')
}

export function channelIdentity(channel: Pick<Channel, 'id' | 'name' | 'number'>): Identity {
  const curated = IDENTITIES[channel.id]
  if (curated) return curated
  return { color: PALETTE[channel.number % PALETTE.length], mono: deriveMono(channel.name) }
}
