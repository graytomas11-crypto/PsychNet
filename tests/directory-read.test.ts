import { test } from 'node:test'
import assert from 'node:assert/strict'
import { publicRead } from '../lib/public-read'
import { checkRole } from '../lib/civic/live-roles'
import type { Representative } from '../lib/civic/shared'

const url = 'https://example.org/person.yml'
test('A temporary directory failure gets a single fresh credential-free GET at the same address', async (t) => {
  const attempts: string[] = []
  const delays: number[] = []
  let fail: number | 'transport' = 503
  t.mock.method(globalThis, 'fetch', async (target: string, init: RequestInit) => {
    attempts.push(target)
    assert.equal(init.method, 'GET')
    assert.equal(init.referrerPolicy, 'no-referrer')
    assert.equal(init.credentials, 'omit')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.redirect, 'error')
    assert.equal(init.body, undefined)
    assert.ok(init.signal)
    if (attempts.length === 1) {
      if (fail === 'transport') throw Error('Offline')
      return new Response('', { status: fail, headers: fail === 429 ? { 'Retry-After': '2' } : {} })
    }
    return new Response('current')
  })
  for (fail of [503, 502, 408, 429, 'transport'] as const) {
    attempts.length = 0
    delays.length = 0
    assert.deepEqual(
      await publicRead(url, 'role', async (ms) => {
        delays.push(ms)
      }),
      { status: 'read', text: 'current' },
    )
    assert.deepEqual(attempts, [url, url])
    assert.deepEqual(delays, [fail === 429 ? 2000 : 300])
  }
})

test('A permanent, excessive or deferred response is never silently retried', async (t) => {
  let index = 0,
    calls = 0
  const replies = [
    new Response(null, { status: 404 }),
    new Response(null, { status: 410 }),
    new Response(null, { status: 403 }),
    new Response(null, { status: 206 }),
    new Response(null, { status: 302 }),
    new Response('x', { headers: { 'Content-Length': '65000' } }),
    new Response('é'.repeat(32001)),
    new Response('', { status: 429, headers: { 'Retry-After': '120' } }),
    new Response('', { status: 503, headers: { 'Retry-After': 'invalid' } }),
  ]
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    return replies[index]
  })
  for (index = 0; index < replies.length; index++) {
    const read = await publicRead(url, 'role', async () => assert.fail('unexpected retry'))
    assert.equal(read.status, index >= 7 ? 'unavailable' : 'invalid')
    assert.equal(calls, index + 1)
  }
})

test('Outages stop after two attempts, including an interrupted response body', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    return new Response(
      new ReadableStream({
        start(c) {
          c.error(new Error('Read interrupted'))
        },
      }),
    )
  })
  const result = await publicRead(url, 'directory', async () => {})
  assert.equal(result.status, 'unavailable')
  assert.equal(calls, 2)
})

test('A recovered individual role still requires the right identity, office, state and district', async (t) => {
  const person = 'ocd-person/11111111-1111-1111-1111-111111111111'
  const candidate = { id: person, chamber: 'lower', seat: '30', slug: 'Candidate' }
  const office: Representative = {
    id: person,
    name: 'Representative Pat Example',
    level: 'State',
    district: 'State House District 30',
    source: 'state',
    sourceName: 'Open States snapshot',
  }
  const yaml =
    'id: ' +
    person +
    '\nroles:\n- type: lower\n  district: 30\n  jurisdiction: ocd-jurisdiction/country:us/state:or/government\n'
  let second = new Response(yaml),
    calls = 0
  const day = new Date().toISOString().slice(0, 10)
  t.mock.method(globalThis, 'fetch', async () =>
    ++calls % 2 ? new Response(null, { status: 503 }) : second,
  )
  assert.equal((await checkRole('OR', candidate, office, day))?.sourceName, 'Open States')
  for (const response of [
    new Response(yaml.replace('district: 30', 'district: 31')),
    new Response(null, { status: 410 }),
  ]) {
    second = response
    assert.equal(await checkRole('OR', candidate, office, day), undefined)
  }
  second = new Response(null, { status: 504 })
  assert.equal((await checkRole('OR', candidate, office, day))?.sourceName, office.sourceName)
  assert.equal(calls, 8)
})

test('Streamed directory limits apply to bytes, including split requests with non-ASCII names', async (t) => {
  const original = 'Renée Example'
  const text = new TextEncoder().encode(original)
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(text.slice(0, 4))
      c.enqueue(text.slice(4))
      c.close()
    },
  })
  t.mock.method(globalThis, 'fetch', async () => new Response(body))
  assert.deepEqual(await publicRead(url, 'municipality'), { status: 'read', text: original })
})

test('A dropped feed and a 503 recover only from the same exact public GET with no credentials', async (t) => {
  const requests: { url: string; init: RequestInit }[] = []
  const delays: number[] = []
  const feed = 'https://example.org/current.json'
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push({ url, init })
    if (requests.length === 1) throw Error('connection reset')
    if (requests.length === 2) return new Response(null, { status: 503 })
    return Response.json({ record: 42 })
  })
  const data = await publicRead(feed, 'feed', async (delay) => {
    delays.push(delay)
  })
  assert.deepEqual(data, { status: 'read', text: '{"record":42}' })
  assert.deepEqual(delays, [300, 850])
  assert.equal(requests.length, 3)
  for (const req of requests) {
    assert.equal(req.url, feed)
    assert.equal(req.init.method, 'GET')
    assert.equal(req.init.redirect, 'error')
    assert.equal(req.init.referrerPolicy, 'no-referrer')
    assert.equal(req.init.credentials, 'omit')
    assert.equal(req.init.cache, 'no-store')
    assert.ok(req.init.signal)
  }
})

test('Public data stops after three failures and honors a long deferral without repeating a request', async (t) => {
  let calls = 0,
    waits = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    if (calls < 4) return new Response(null, { status: 502 })
    return new Response(null, { status: 429, headers: { 'Retry-After': '3600' } })
  })
  const pause = async () => {
    waits++
  }
  assert.equal((await publicRead(url, 'feed', pause)).status, 'unavailable')
  assert.equal(calls, 3)
  assert.equal(waits, 2)
  assert.equal((await publicRead(url, 'feed', pause)).status, 'unavailable')
  assert.equal(calls, 4)
  assert.equal(waits, 2)
})
