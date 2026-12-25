import type { Tier } from '@couchmayne/schedule'

/** What the declared rights amount to. `unknown` means nothing usable was declared. */
export type Licence = 'open' | 'restricted' | 'unknown'

function readOne(value: string): Licence {
  let url: URL
  try {
    // Some are typed without the https://.
    url = new URL(/^https?:/i.test(value) ? value : `https://${value.replace(/^\/+/, '')}`)
  } catch {
    return 'unknown'
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  const [section, name] = url.pathname.toLowerCase().split('/').filter(Boolean)

  if (host === 'creativecommons.org') {
    // /publicdomain/zero/1.0/, /publicdomain/mark/1.0/, /licenses/publicdomain/
    if (section === 'publicdomain') return 'open'
    if (section !== 'licenses' || !name) return 'unknown'
    // Only these let anyone show the work, whole or cut, on any kind of site.
    return ['publicdomain', 'by', 'by-sa'].includes(name) ? 'open' : 'restricted'
  }

  if (host === 'rightsstatements.org') {
    // /vocab/InC/1.0/, /page/NoC-US/1.0/
    if (name === 'noc-us') return 'open'
    if (name?.startsWith('inc') || name?.startsWith('noc-')) return 'restricted'
  }
  return 'unknown'
}

/** Read an item's declared licence URLs. If they disagree, the strictest counts. */
export function readLicence(urls: readonly string[] = []): Licence {
  // One field sometimes holds several addresses.
  const all = urls.flatMap((u) => u.trim().split(/[\s,;]+(?=https?:)/i)).map(readOne)
  if (all.includes('restricted')) return 'restricted'
  return all.includes('open') ? 'open' : 'unknown'
}

/**
 * The tier for one item. A declared licence decides. With none, the item gets
 * its channel's tier only if `trusted`: it was picked by hand, or comes from a
 * collection the config vouches for. Anything else is grey.
 */
export function tierFor(licence: Licence, channelTier: Tier, trusted: boolean): Tier {
  if (licence === 'open') return 'clean'
  if (licence === 'restricted') return 'grey'
  return trusted ? channelTier : 'grey'
}
