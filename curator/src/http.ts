// Fetching from archive.org, politely: a busy or briefly broken server gets a
// few more chances with growing pauses, and says itself how long to wait when
// it sends Retry-After.

export interface Http {
  fetch: typeof fetch
  sleep: (ms: number) => Promise<void>
  /** Tries in total, the first one included. */
  attempts: number
  /** Pause before the second try; doubles each time. */
  baseDelayMs: number
  /** Longest single pause, whatever Retry-After asks for. */
  maxDelayMs: number
  timeoutMs: number
}

export const defaultHttp: Http = {
  fetch: (...args) => globalThis.fetch(...args),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  attempts: 4,
  baseDelayMs: 1_000,
  maxDelayMs: 30_000,
  timeoutMs: 20_000,
}

function isTransient(status: number): boolean {
  return status === 429 || status === 408 || status >= 500
}

/** Retry-After is either seconds or an HTTP date. */
function retryAfterMs(res: Response): number | undefined {
  const value = res.headers.get('retry-after')
  if (!value) return undefined
  if (/^\d+$/.test(value.trim())) return Number(value) * 1000
  const at = Date.parse(value)
  return Number.isNaN(at) ? undefined : Math.max(0, at - Date.now())
}

/**
 * Whether archive.org looks down, going by what was asked so far. Asking about
 * the rest would only take hours to reach the same answer.
 */
export const looksDown = (failed: number, asked: number): boolean => failed >= 12 && failed * 2 >= asked

/** Let go of a response whose body nobody will read, so its connection is freed. */
export async function discard(res: Response): Promise<void> {
  await res.body?.cancel().catch(() => {})
}

/**
 * Fetch, retrying 429, 5xx and network errors. Returns the last response
 * whatever its status, and throws only if the last try never got one.
 */
export async function fetchWithRetry(
  url: string,
  init: RequestInit = {},
  http: Http = defaultHttp,
): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const last = attempt >= http.attempts
    let wait = http.baseDelayMs * 2 ** (attempt - 1)
    try {
      const res = await http.fetch(url, { ...init, signal: AbortSignal.timeout(http.timeoutMs) })
      if (last || !isTransient(res.status)) return res
      wait = retryAfterMs(res) ?? wait
      await discard(res)
    } catch (err) {
      if (last) throw new Error(`no answer from ${new URL(url).host} (${(err as Error).message})`, { cause: err })
    }
    await http.sleep(Math.min(wait, http.maxDelayMs))
  }
}

/** Fetch JSON; any non-2xx status or unreadable body is an error. */
export async function fetchJson(url: string, what: string, http: Http = defaultHttp): Promise<unknown> {
  const res = await fetchWithRetry(url, {}, http)
  if (!res.ok) {
    await discard(res)
    throw new Error(`${what} failed: ${res.status} ${res.statusText}`.trim())
  }
  try {
    return await res.json()
  } catch {
    throw new Error(`${what} failed: the answer was not JSON`)
  }
}
