// Only for the app’s public data and directory GETs. Two sequential lookup
// stages (districts, then roles) share a maximum of 13.25 seconds.
const limits = {
  feed: { bytes: 4_000_000, attempt: 6800, total: 12000 },
  directory: { bytes: 2000000, attempt: 5500, total: 7500 },
  district: { bytes: 2000000, attempt: 4200, total: 7500 },
  place: { bytes: 32000, attempt: 4200, total: 7500 },
  roster: { bytes: 2000000, attempt: 4200, total: 7500 },
  role: { bytes: 64000, attempt: 3500, total: 5750 },
  municipality: { bytes: 32000, attempt: 4500, total: 7500 },
}
type PublicSource = keyof typeof limits
type Reading = { status: 'read'; text: string } | { status: 'unavailable' | 'invalid' }
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

// A permanent HTTP response is invalid. An unreadable Retry-After holds the request.
export function retryDelay(response: Response, status = response.status) {
  if (![408, 425, 429, 500, 502, 503, 504].includes(status)) return null
  const value = response.headers.get('Retry-After')?.trim()
  if (!value) return status === 429 ? 1000 : 300
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now()
  return Number.isFinite(ms) ? Math.max(300, ms) : Infinity
}

// A TIGERweb JSON response can report a service error inside HTTP 200.
// Never trust a partial result alongside an error or retry an empty match.
function censusStatus(text: string, field: 'features' | 'results') {
  try {
    const reply = JSON.parse(text)
    if (reply?.error !== undefined) {
      const code = reply.error?.code
      return Number.isInteger(code) && code >= 400 ? code : 400
    }
    return Array.isArray(reply?.[field]) ? 200 : 400
  } catch {
    return 400
  }
}

// Retry temporary failures only at the exact same public URL. Allow a
// second recovery for the feed and geographic lookups within their deadlines.
// Do not retry an explicit removal or accept a redirected, oversized or
// malformed record. Callers still validate the feed, role or jurisdiction.
export async function publicRead(url: string, source: PublicSource, pause = wait): Promise<Reading> {
  const limit = limits[source]
  const until = performance.now() + limit.total
  const census = source === 'district' ? 'results' : source === 'place' ? 'features' : null
  const attempts = source === 'feed' || source === 'roster' || census ? 3 : 2
  for (let attempt = 0; attempt < attempts; attempt++) {
    const remaining = Math.floor(until - performance.now())
    if (remaining < 200) break
    let delay = 300
    try {
      const response = await fetch(url, {
        method: 'GET',
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        signal: AbortSignal.timeout(Math.min(remaining, limit.attempt)),
      })
      if (response.redirected || Number(response.headers.get('Content-Length')) > limit.bytes) {
        await response.body?.cancel().catch(() => {})
        return { status: 'invalid' }
      }
      let status = response.status
      if (status === 200) {
        const stream = response.body?.getReader()
        if (!stream) return { status: 'invalid' }
        const decoder = new TextDecoder()
        let text = '',
          size = 0
        for (;;) {
          const chunk = await stream.read()
          if (chunk.done) break
          size += chunk.value.byteLength
          if (size > limit.bytes) {
            await stream.cancel().catch(() => {})
            return { status: 'invalid' }
          }
          text += decoder.decode(chunk.value, { stream: true })
        }
        text += decoder.decode()
        if (census) status = censusStatus(text, census)
        if (status === 200) return { status: 'read', text }
      } else await response.body?.cancel().catch(() => {})
      const next = retryDelay(response, status)
      if (next === null) return { status: 'invalid' }
      delay = next
    } catch {
      // Includes interrupted response bodies, offline transitions and timeouts.
    }
    if (attempt) delay = Math.max(delay, 850)
    if (attempt + 1 >= attempts || !Number.isFinite(delay) || performance.now() + delay + 200 > until)
      break
    await pause(delay)
  }
  return { status: 'unavailable' }
}

export async function publicText(url: string, source: PublicSource) {
  const result = await publicRead(url, source)
  return result.status === 'read' ? result.text : ''
}
