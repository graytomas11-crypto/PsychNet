import test from 'node:test'
import assert from 'node:assert/strict'
import type { Page, Response } from '@playwright/test'
import { documentStatus, homepageDelay, openHomepage, sites } from '../scripts/ci/homepage'

// Test the real navigation loop with explicit response metadata. No real HTTP
// requests, reduced delays or retry overrides enter the browser suite.
function scenario(
  home: string,
  codes: number[],
  options: {
    url?: string
    current?: string
    title?: string
    method?: string
    frame?: boolean
    redirect?: boolean
    headers?: Record<string, string>
    worker?: boolean
    interrupted?: boolean
  } = {},
) {
  const main = {}
  const seen: Response[] = []
  const calls: string[] = []
  function read(kind: string) {
    calls.push(kind)
    if (options.interrupted) throw Error('net::ERR_CERT_INVALID')
    const status = codes[seen.length]
    assert.ok(status, 'Unexpected extra read')
    const response = {
      status: () => status,
      url: () => options.url ?? home,
      fromServiceWorker: () => Boolean(options.worker),
      headers: () => ({ 'content-type': 'text/html; charset=utf-8', ...options.headers }),
      request: () => ({
        url: () => options.url ?? home,
        method: () => options.method ?? 'GET',
        isNavigationRequest: () => true,
        frame: () => (options.frame ? {} : main),
        resourceType: () => 'document',
        redirectedFrom: () => (options.redirect ? {} : null),
      }),
    } as unknown as Response
    seen.push(response)
    return response
  }
  const page = {
    mainFrame: () => main,
    url: () => options.current ?? home,
    title: async () =>
      options.title ??
      (seen.at(-1)?.status() === 200 ? 'PsychNet · Science Explorer' : 'Service unavailable'),
    goto: async (url: string) => read(url),
    reload: async () => read('reload'),
  } as unknown as Page
  return { page, calls, seen }
}

test('Only temporary homepage statuses allow bounded delays, including Retry-After dates', () => {
  const now = Date.UTC(2027, 0, 2, 9)
  for (const code of [408, 425, 429, 500, 502, 503, 504]) {
    assert.equal(homepageDelay(code, 0), 1000)
    assert.equal(homepageDelay(code, 1), 2000)
    assert.equal(homepageDelay(code, 2), null)
  }
  for (const code of [200, 204, 301, 304, 401, 403, 404, 410, 418, 451, 501, 505])
    assert.equal(homepageDelay(code, 0, '1'), null)
  assert.equal(homepageDelay(429, 0, '3'), 3000)
  assert.equal(homepageDelay(503, 1, '0'), 2000)
  assert.equal(homepageDelay(503, 0, new Date(now + 4000).toUTCString(), now), 4000)
  for (const invalid of ['', '-1', '1.5', '0x10', '1, 2', 'tomorrow', '2027-01-02', '9'.repeat(32)])
    assert.equal(homepageDelay(503, 0, invalid), null)
})

test('Temporary errors recover only through a real additional GET on the same page', async () => {
  const { page, calls, seen } = scenario(sites.pages, [503, 502, 200])
  assert.equal((await openHomepage(page, sites.pages)).status(), 200)
  assert.deepEqual(calls, [sites.pages, sites.pages, sites.pages])
  assert.deepEqual(seen.slice(0, 2).map(documentStatus), [
    { type: 'homepage retry', description: '503' },
    { type: 'homepage retry', description: '502' },
  ])
})

test('Persistent outages stop after three reads, retaining the last failure for reporting', async () => {
  const { page, calls, seen } = scenario(sites.chat, [504, 503, 500, 200])
  assert.equal((await openHomepage(page, sites.chat)).status(), 500)
  assert.equal(calls.length, 3)
  assert.deepEqual(documentStatus(seen[2]), { type: 'site document status', description: '500' })
})

test('Reload stays a reload and a permanent error ends recovery immediately', async () => {
  const { page, calls, seen } = scenario(sites.chat, [429, 403, 200])
  assert.equal((await openHomepage(page, sites.chat, true)).status(), 403)
  assert.deepEqual(calls, ['reload', 'reload'])
  assert.deepEqual(documentStatus(seen[1]), { type: 'site document status', description: '403' })
  const drift = scenario(sites.chat, [200], { current: sites.chat + 'saved/' })
  await assert.rejects(openHomepage(drift.page, sites.chat, true), /location/)
  assert.equal(drift.calls.length, 0)
})

test('Permanent responses, long holds and invalid rate limits are never retried', async () => {
  const denied: [number, Record<string, string>][] = [
    [401, {}],
    [403, {}],
    [404, {}],
    [429, { 'retry-after': '3600' }],
    [503, { 'retry-after': 'bad' }],
  ]
  for (const [code, headers] of denied) {
    const { page, calls } = scenario(sites.pages, [code, 200], { headers })
    assert.equal((await openHomepage(page, sites.pages)).status(), code)
    assert.equal(calls.length, 1)
  }
})

test('No retry on redirects, access controls, unrecognized documents, changed targets or browser errors', async () => {
  for (const home of [
    sites.pages + '?v=1',
    sites.chat + 'other/',
    sites.pages + '#detail',
    'https://example.org/',
  ]) {
    const { page, calls } = scenario(home, [503])
    await assert.rejects(openHomepage(page, home), /Unregistered/)
    assert.equal(calls.length, 0)
  }
  const unsafe: Parameters<typeof scenario>[2][] = [
    { headers: { 'cf-mitigated': 'challenge' } },
    { headers: { 'x-amzn-waf-action': 'captcha' } },
    { headers: { 'www-authenticate': 'Basic' } },
    { headers: { location: sites.chat } },
    { title: 'Just a moment...' },
    { method: 'POST' },
    { frame: true },
    { redirect: true },
    { worker: true },
    { url: sites.chat },
    { current: sites.pages + '?changed=1' },
    { interrupted: true },
  ]
  for (const options of unsafe) {
    const { page, calls } = scenario(sites.pages, [503, 200], options)
    await assert.rejects(openHomepage(page, sites.pages), /homepage|Homepage|ERR_CERT/)
    assert.equal(calls.length, 1)
  }
  const invalidHome: Parameters<typeof scenario>[2][] = [
    { title: 'PsychNet · Access denied' },
    { headers: { 'content-type': 'text/html-other' } },
    { headers: { 'cf-mitigated': 'challenge' } },
  ]
  for (const options of invalidHome) {
    const { page, calls } = scenario(sites.pages, [200, 200], options)
    await assert.rejects(openHomepage(page, sites.pages), /homepage/)
    assert.equal(calls.length, 1)
  }
})
