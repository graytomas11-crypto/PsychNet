import { safetyPrompt, unsafe } from './safety'

// Server only. No base URL or model means that no provider receives data.
export async function complete(system: string, user: string): Promise<string | null> {
  if (typeof window !== 'undefined' || process.env.NEXT_PUBLIC_PAGES_BASE) return null
  const { LLM_BASE_URL: base, LLM_MODEL: model, LLM_API_KEY: key } = process.env
  if (!base || !model) return null
  try {
    const url = new URL(base.replace(/\/+$/, '') + '/chat/completions')
    if (
      url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    )
      return null
    const res = await fetch(url, {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: {
        'Content-Type': 'application/json',
        ...(key ? { Authorization: 'Bearer ' + key } : {}),
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 800,
        messages: [
          { role: 'system', content: safetyPrompt + '\n' + system },
          { role: 'user', content: user },
        ],
      }),
    })
    if (!res.ok) return null
    const value = (await res.json())?.choices?.[0]?.message?.content
    if (typeof value !== 'string' || !value.trim() || /REFUSE/.test(value) || unsafe(value)) return null
    return value.trim()
  } catch {
    return null
  }
}
