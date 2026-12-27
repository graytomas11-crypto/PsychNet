// Only for the public GETs made by the directory adapters. Two sequential
// stages (districts, then roles) share a maximum of 13.25 seconds.
const limits = {
  directory: { bytes: 2000000, attempt: 5500, total: 7500 },
  role: { bytes: 64000, attempt: 3500, total: 5750 },
  municipality: { bytes: 32000, attempt: 4500, total: 7500 },
}
type Directory = keyof typeof limits
type Reading = { status: 'read'; text: string } | { status: 'unavailable' | 'invalid' }
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

function delayFor(response: Response) {
  const value = response.headers.get('Retry-After')?.trim()
  if (!value) return response.status === 429 ? 1000 : 300
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now()
  return Number.isFinite(ms) ? Math.max(300, ms) : Infinity
}

// Retry a temporary connection failure once at the exact same public URL.
// Do not retry an explicit removal or accept a redirected, oversized or
// malformed record. The caller must still verify the role and jurisdiction.
export async function directoryRead(url: string, source: Directory, pause = wait): Promise<Reading> {
  const limit = limits[source]
  const until = performance.now() + limit.total
  for (let attempt = 0; attempt < 2; attempt++) {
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
      if (response.status === 200) {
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
        return { status: 'read', text: text + decoder.decode() }
      }
      await response.body?.cancel().catch(() => {})
      if (![408, 425, 429, 500, 502, 503, 504].includes(response.status)) return { status: 'invalid' }
      delay = delayFor(response)
    } catch {
      // Includes interrupted response bodies, offline transitions and timeouts.
    }
    if (attempt || !Number.isFinite(delay) || performance.now() + delay + 200 > until) break
    await pause(delay)
  }
  return { status: 'unavailable' }
}

export async function directoryText(url: string, source: Directory) {
  const result = await directoryRead(url, source)
  return result.status === 'read' ? result.text : ''
}
