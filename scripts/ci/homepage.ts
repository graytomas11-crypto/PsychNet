import type { Page, Response } from '@playwright/test'
import { setTimeout as pause } from 'node:timers/promises'

export const sites = {
  pages: 'https://graytomas11-crypto.github.io/PsychNet/',
  chat: 'https://psychnet.graysontomas.chatgpt.site/PsychNet/',
}

export const transientStatus = (status: number) => [408, 425, 429, 500, 502, 503, 504].includes(status)

// Only an integer number of seconds or a canonical HTTP date is usable.
// Never shorten a publisher's requested delay to make it fit our budget.
export function homepageDelay(status: number, attempt: number, value?: string, now = Date.now()) {
  if (!transientStatus(status) || (attempt !== 0 && attempt !== 1)) return null
  const backoff = attempt === 0 ? 1000 : 2000
  if (value === undefined) return backoff
  const header = value.trim()
  if (/^\d+$/.test(header)) {
    const ms = Number(header) * 1000
    return Number.isSafeInteger(ms) ? Math.max(backoff, ms) : null
  }
  const time = Date.parse(header)
  if (!Number.isFinite(time) || new Date(time).toUTCString() !== header) return null
  return Math.max(backoff, time - now)
}

// Keep earlier HTTP errors visible without reporting a recovered 503 as
// the reason for a later failed assertion. No page or URL data is retained.
const retried = new WeakSet<Response>()
export function documentStatus(response: Response) {
  return {
    type: retried.has(response) ? 'homepage retry' : 'site document status',
    description: String(response.status()),
  }
}

// All attempts use the same guarded page, with normal browser navigation.
// No request interception, alternate host, exception handling or test retry.
export async function openHomepage(page: Page, home: string, reload = false) {
  if (!Object.values(sites).includes(home)) throw Error('Unregistered homepage')
  const until = performance.now() + 15_000
  for (let attempt = 0; ; attempt++) {
    if ((reload || attempt) && page.url() !== home) throw Error('Homepage location changed')
    // Keep the initial test timeout. Only retries draw on the remaining window.
    const options = attempt ? { timeout: Math.max(1, Math.floor(until - performance.now())) } : {}
    const response = reload ? await page.reload(options) : await page.goto(home, options)
    if (!response) throw Error('Missing homepage response')
    const request = response.request()
    const headers = response.headers()
    if (
      response.url() !== home ||
      request.url() !== home ||
      page.url() !== home ||
      !request.isNavigationRequest() ||
      request.frame() !== page.mainFrame() ||
      request.method() !== 'GET' ||
      request.resourceType() !== 'document' ||
      request.redirectedFrom() ||
      response.fromServiceWorker()
    )
      throw Error('Expected direct homepage navigation')
    if (
      'cf-mitigated' in headers ||
      'x-amzn-waf-action' in headers ||
      'www-authenticate' in headers ||
      'proxy-authenticate' in headers ||
      'location' in headers
    )
      throw Error('Unexpected homepage challenge or redirect')
    const status = response.status()
    if (status === 200) {
      if (
        !/^text\/html(?:\s*;|\s*$)/i.test(headers['content-type'] ?? '') ||
        (await page.title()) !== 'PsychNet · Science Explorer'
      )
        throw Error('Unrecognized PsychNet homepage')
      return response
    }
    const delay = homepageDelay(status, attempt, headers['retry-after'])
    if (delay === null || performance.now() + delay + 1000 > until) return response
    if (
      /just a moment|attention required|access denied|security check|verify you are human|captcha|forbidden/i.test(
        await page.title(),
      )
    )
      throw Error('Unexpected homepage access check')
    await pause(delay)
    if (performance.now() + 1000 > until) return response
    if (page.url() !== home) throw Error('Homepage location changed')
    retried.add(response)
  }
}
