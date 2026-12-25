import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { parseDuration, pickMp4, readMetadata, searchIdentifiers, tidyTitle, type ArchiveFile } from './archive.js'
import { fetchWithRetry } from './http.js'
import { fakeArchive } from './fake-archive.js'

const pick = (id: string, files: Array<[string, string | number, object?]>) =>
  pickMp4(id, files.map(([name, length, more]): ArchiveFile => ({ name, length, ...more })))?.name

describe('parseDuration', () => {
  it('reads every way archive.org writes a length', () => {
    const cases: Array<[unknown, number | undefined]> = [
      [5400.4, 5400], ['5400.4', 5400], ['45:12', 2712], ['1:30:00', 5400], ['00:01:05.5', 66],
      ['90 minutes', 5400], ['1 hr 30 min', 5400], ['1h30m', 5400], ['28 min.', 1680], ['2 hours', 7200], ['30 sec', 30],
      ['58:30 minutes', 3510], ['approx. 58:30', 3510], ['00:28:50 min', 1730],
      ['0', undefined], [0, undefined], ['', undefined], ['unknown', undefined], ['8mm', undefined], [undefined, undefined], [NaN, undefined],
    ]
    for (const [input, want] of cases) assert.equal(parseDuration(input), want, String(input))
  })
})

describe('pickMp4', () => {
  it('takes the feature over a trailer with a better-looking name', () => {
    assert.equal(pick('film', [['trailer_512kb.mp4', 90], ['feature.mp4', '1:30:00']]), 'feature.mp4')
    assert.equal(pick('film', [['film.mp4', 120], ['disc1.mp4', 5400]]), 'disc1.mp4')
  })

  it('prefers the file named after the item, then .ia, then _512kb', () => {
    const all: Array<[string, number]> = [['other.mp4', 5410], ['film_512kb.mp4', 5400], ['film.ia.mp4', 5400], ['film.mp4', 5400]]
    assert.equal(pick('film', all), 'film.mp4')
    assert.equal(pick('film', all.slice(0, 3)), 'film.ia.mp4')
    assert.equal(pick('film', all.slice(0, 2)), 'film_512kb.mp4')
    assert.equal(pick('film', [['a.mp4', 5400], ['b_512kb.mp4', 5390]]), 'b_512kb.mp4')
  })

  it('starts a season at its first episode, not its longest', () => {
    const season: Array<[string, number]> = [
      ['Show 10.mp4', 1320], ['Show 10_512kb.mp4', 1320], ['Show 2.mp4', 1320],
      ['Show 1.ia.mp4', 1310], ['Finale.mp4', 2600], ['Show 1 promo.mp4', 60],
    ]
    assert.equal(pick('show', season.filter(([n]) => n !== 'Finale.mp4')), 'Show 1.ia.mp4')
    assert.equal(pick('show', [...season, ['ZZ Finale.mp4', 2600]].filter(([n]) => n !== 'Finale.mp4') as typeof season), 'Show 1.ia.mp4')
  })

  it('takes the whole film over its two halves', () => {
    assert.equal(pick('x', [['whole.mp4', 5400], ['part1.mp4', 2700], ['part2.mp4', 2700]]), 'whole.mp4')
  })

  it('does not start a season on an unnumbered extra', () => {
    assert.equal(pick('x', [['Behind the scenes.mp4', 900], ['Show S01E02.mp4', 1300], ['Show S01E01.mp4', 1300]]), 'Show S01E01.mp4')
  })

  it('leaves an H.265 upload for the copy archive.org made of it, if there is one', () => {
    assert.equal(pick('film-x265', [['film-x265.mp4', 5400], ['film-x265.ia.mp4', 5400]]), 'film-x265.ia.mp4')
    assert.equal(pick('x', [['Film HEVC.mp4', 5400.4], ['Film HEVC.ia.mp4', 5400]]), 'Film HEVC.ia.mp4')
    assert.equal(pick('film-x265', [['film-x265.mp4', 5400]]), 'film-x265.mp4')
  })

  it('never picks a private file', () => {
    assert.equal(pick('film', [['film.mp4', 5400, { private: 'true' }], ['film_512kb.mp4', 5400]]), 'film_512kb.mp4')
    assert.equal(pick('film', [['film.mp4', 5400, { private: true }]]), undefined)
  })

  it('still picks something when no lengths are given', () => {
    assert.equal(pickMp4('film', [{ name: 'a.mp4' }, { name: 'film.mp4' }])?.name, 'film.mp4')
    assert.equal(pickMp4('film', undefined), undefined)
  })
})

describe('readMetadata', () => {
  it('encodes awkward file names, keeping folders', () => {
    const r = readMetadata('moovies-7', { metadata: {}, files: [{ name: 'disc 1/MOOVIES #7? 100%.mp4', length: '600' }] })
    assert.equal(r.mp4Url, 'https://archive.org/download/moovies-7/disc%201/MOOVIES%20%237%3F%20100%25.mp4')
    const url = new URL(r.mp4Url as string)
    assert.equal(url.hash + url.search, '')
  })

  it('marks items nobody can watch', () => {
    const files = [{ name: 'x.mp4', length: '600' }]
    assert.equal(readMetadata('x', { is_dark: true }).unavailable, 'dark')
    assert.equal(readMetadata('x', {}).unavailable, 'missing')
    assert.equal(readMetadata('x', null).unavailable, 'missing')
    assert.equal(readMetadata('x', { metadata: { 'access-restricted-item': 'true' }, files }).unavailable, 'restricted')
    assert.equal(readMetadata('x', { metadata: { 'access-restricted-item': 'false' }, files }).unavailable, undefined)
  })

  it('takes fields given as lists, and falls back to the runtime', () => {
    const r = readMetadata('x', {
      metadata: {
        title: ['  First   &amp; best.avi', 'Second'], creator: ['A', 'B'], runtime: '90 minutes',
        licenseurl: ['http://rightsstatements.org/vocab/InC/1.0/'], subject: 'one; two', date: '1951-03-27',
      },
      files: [{ name: 'x.mp4', length: '0' }],
    })
    assert.equal(r.title, 'First & best')
    assert.equal(r.creator, 'A, B')
    assert.equal(r.durationSec, 5400)
    assert.deepEqual(r.licenseUrls, ['http://rightsstatements.org/vocab/InC/1.0/'])
    assert.deepEqual(r.tags, ['one', 'two'])
    assert.equal(r.decade, '1950s')
    // "90" could be minutes or seconds.
    assert.equal(readMetadata('x', { metadata: { runtime: '90' }, files: [{ name: 'x.mp4' }] }).durationSec, 0)
  })
})

describe('tidyTitle', () => {
  it('tidies spacing, entities and file-name titles, and leaves the rest', () => {
    assert.equal(tidyTitle('viva_la_bam_2x01.mp4'), 'viva la bam 2x01')
    assert.equal(tidyTitle('It&#39;s &quot;on&quot;'), 'It\'s "on"')
    assert.equal(tidyTitle('LA MÁSCARA DE FUEGO – (1941) VOSE'), 'LA MÁSCARA DE FUEGO – (1941) VOSE')
    assert.equal(tidyTitle('Family 👨‍👩‍👧 snake_case stays'), 'Family 👨‍👩‍👧 snake_case stays')
  })
})

describe('talking to archive.org', () => {
  it('retries busy and broken answers, waiting as long as it is told, within reason', async () => {
    const answers = [
      new Response('', { status: 429, headers: { 'retry-after': '3' } }),
      new Response('', { status: 503, headers: { 'retry-after': '86400' } }),
      new Response('ok'),
    ]
    const fake = fakeArchive()
    const res = await fetchWithRetry('https://archive.org/x', {}, { ...fake.http, fetch: async () => answers.shift() as Response })
    assert.equal(await res.text(), 'ok')
    assert.deepEqual(fake.sleeps, [3000, 5000])
  })

  it('retries a dropped connection with growing pauses, then gives up', async () => {
    const fake = fakeArchive()
    let tries = 0
    const fetch = async () => {
      tries++
      throw new TypeError('fetch failed')
    }
    await assert.rejects(fetchWithRetry('https://archive.org/x', {}, { ...fake.http, fetch }), /fetch failed/)
    assert.equal(tries, 3)
    assert.deepEqual(fake.sleeps, [100, 200])
  })

  it('does not retry a plain 404', async () => {
    const fake = fakeArchive()
    fake.search.q = 404
    await assert.rejects(searchIdentifiers('q', {}, fake.http), /search failed: 404/)
    assert.equal(fake.calls.length, 1)
  })

  it('treats an answer without a result list as a failed search, not an empty one', async () => {
    const fake = fakeArchive()
    const fetch = async () => Response.json({ error: 'try later' })
    await assert.rejects(searchIdentifiers('q', {}, { ...fake.http, fetch }), /search failed/)
  })
})
