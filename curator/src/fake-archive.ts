// A pretend archive.org for the tests: nothing here touches the network.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Http } from './http.js'
import type { ChannelDef, CuratorConfig } from './config.js'

export type Answer = object | number | Error | (() => Response | Error)

export interface FakeArchive {
  http: Http
  /** Every address asked for, in order. */
  calls: string[]
  /** Every pause taken, in ms. */
  sleeps: number[]
  /** Search results by query; a number is an HTTP status, an Error a dropped connection. */
  search: Record<string, string[] | number | Error>
  /** Metadata by identifier. Unlisted items get a playable public-domain film. */
  metadata: Record<string, Answer>
  /** Status of a file probe by identifier; 206 when unlisted. */
  files: Record<string, number>
}

export const PD = 'https://creativecommons.org/publicdomain/mark/1.0/'

export function film(id: string, meta: object = { licenseurl: PD }, length: string | number = 600): object {
  return { metadata: { title: id, ...meta }, files: [{ name: `${id}.mp4`, length: String(length) }] }
}

export function fakeArchive(): FakeArchive {
  const fake: FakeArchive = {
    calls: [],
    sleeps: [],
    search: {},
    metadata: {},
    files: {},
    http: {
      attempts: 3,
      baseDelayMs: 100,
      maxDelayMs: 5_000,
      timeoutMs: 1_000,
      sleep: async (ms) => {
        fake.sleeps.push(ms)
      },
      fetch: async (input) => {
        const url = new URL(String(input))
        fake.calls.push(url.href)
        const id = decodeURIComponent(url.pathname.split('/')[2] ?? '')
        if (url.pathname === '/advancedsearch.php') {
          const hits = fake.search[url.searchParams.get('q') ?? ''] ?? []
          return reply(Array.isArray(hits) ? { response: { docs: hits.map((identifier) => ({ identifier })) } } : hits)
        }
        if (url.pathname.startsWith('/metadata/')) return reply(fake.metadata[id] ?? film(id))
        if (url.pathname.startsWith('/download/')) return new Response('x', { status: fake.files[id] ?? 206 })
        throw new Error(`the tests don't expect ${url.href}`)
      },
    },
  }
  return fake
}

function reply(answer: Answer): Response {
  const got = typeof answer === 'function' ? (answer as () => Response | Error)() : answer
  if (got instanceof Error) throw got
  if (got instanceof Response) return got
  return typeof got === 'number' ? new Response('no', { status: got }) : Response.json(got)
}

export function channelDef(id: string, patch: Partial<ChannelDef> = {}): ChannelDef {
  return { id, name: id, number: 1, tier: 'clean', description: '', search: { query: id }, ...patch }
}

export function configOf(...channels: ChannelDef[]): CuratorConfig {
  return {
    searchRows: 60,
    defaultMaxItems: 30,
    minDurationSec: 60,
    maxDurationSec: 8 * 3600,
    requestDelayMs: 0,
    concurrency: 3,
    channels,
  }
}

export function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'couchmayne-'))
}

export function ids(prefix: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`)
}
