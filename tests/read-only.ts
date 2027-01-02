import { test as base, expect, type Request } from '@playwright/test'
import { HostEvidence, blockedByTest, project } from './host-protection'
import { classify } from './read-policy'

const pages = Boolean(process.env.PAGES_URL?.trim())

const live = pages && process.env.LIVE_PAGES === '1'
// Every write remains blocked. For the protected host, a browser-confirmed
// aborted security check has its own assertion alongside application errors.
export const test = base.extend({
  serviceWorkers: 'block',
  page: async ({ page, baseURL, context }, runTest, info) => {
    const errors = new Set<string>()
    page.on('pageerror', (error) => errors.add(new URL(page.url()).pathname + ' — ' + error.message))
    const protectedSite = live && baseURL === project
    const evidence = new HostEvidence()
    const candidates = new Set<Request>()
    const expected = new Map<string, number>()
    const stopped = new Set<Request>()
    if (protectedSite) {
      await evidence.observe(await context.newCDPSession(page))
      context.on('requestfailed', (req) => {
        if (candidates.has(req) && blockedByTest(req.failure()?.errorText)) stopped.add(req)
      })
      context.on('response', (response) => {
        if (candidates.has(response.request())) errors.add('Unexpected response to a blocked write')
      })
    }
    if (pages) {
      if (!baseURL) throw Error('A Pages test requires an explicit base URL')
      // Keep the first failed document status for the public log. No response
      // contents, paths, query strings or extra requests are needed.
      const site = new URL(baseURL).origin
      page.on('response', (response) => {
        const request = response.request()
        if (
          response.status() >= 400 &&
          request.method() === 'GET' &&
          request.resourceType() === 'document' &&
          new URL(response.url()).origin === site &&
          !info.annotations.some((a) => a.type === 'site document status')
        ) {
          info.annotations.push({ type: 'site document status', description: String(response.status()) })
        }
      })
      await context.route(/^https?:/, async (route) => {
        const request = route.request()
        let result: ReturnType<typeof classify> = 'deny'
        try {
          result = classify(request, page.mainFrame(), baseURL, live)
        } catch {
          errors.add('Missing browser evidence for a blocked request')
        }
        if (result === 'read') return route.continue()
        if (result === 'challenge') {
          candidates.add(request)
          expected.set(request.url(), (expected.get(request.url()) ?? 0) + 1)
        } else {
          errors.add('Blocked unexpected ' + request.method() + ' (' + request.resourceType() + ')')
        }
        return route.abort('blockedbyclient')
      })
    }
    await runTest(page)
    if (protectedSite) {
      await expect
        .poll(
          () =>
            stopped.size === candidates.size &&
            [...expected].every(([url, count]) => evidence.count(url) === count),
          {
            message: 'Every host security request must be script-attributed and blocked by the test',
            timeout: 3000,
          },
        )
        .toBe(true)
      info.annotations.push({
        type: 'host protection',
        description: stopped.size + ' verified and blocked',
      })
      console.log('Host security requests verified and blocked:', stopped.size)
    }
    expect([...errors], 'Unexpected page errors or network requests').toEqual([])
  },
})
