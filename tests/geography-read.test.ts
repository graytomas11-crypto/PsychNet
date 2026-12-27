import { test } from 'node:test'
import assert from 'node:assert/strict'
import { publicRead } from '../lib/public-read'

const url = 'https://example.org/map'
const never = async () => assert.fail('No retry expected')

test('Census and state rosters recover from two interrupted reads only at the same address', async (t) => {
  let calls = 0
  let reply = ''
  const delays: number[] = []
  t.mock.method(globalThis, 'fetch', async (target: string, init: RequestInit) => {
    calls++
    assert.equal(target, url)
    assert.equal(init.method, 'GET')
    assert.equal(init.redirect, 'error')
    assert.equal(init.credentials, 'omit')
    assert.equal(init.referrerPolicy, 'no-referrer')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.body, undefined)
    assert.ok(init.signal)
    if (calls === 1) throw Error('connection lost')
    if (calls === 2) return new Response(null, { status: 502 })
    return new Response(reply)
  })
  for (const source of ['place', 'district', 'roster'] as const) {
    calls = 0
    delays.length = 0
    reply = JSON.stringify({ features: [], results: [], offices: [] })
    const data = await publicRead(url, source, async (ms) => {
      delays.push(ms)
    })
    assert.deepEqual(data, { status: 'read', text: reply })
    assert.equal(calls, 3)
    assert.deepEqual(delays, [300, 850])
  }
})

test('A service error inside an HTTP success cannot supply districts and honors a retry interval', async (t) => {
  const delays: number[] = []
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    if (++calls === 1) return Response.json({ error: { code: 503 }, results: [{ value: 'wrong' }] })
    if (calls === 2) return Response.json({ error: { code: 429 } }, { headers: { 'Retry-After': '2' } })
    return Response.json({ results: [{ value: 'right' }] })
  })
  const data = await publicRead(url, 'district', async (ms) => {
    delays.push(ms)
  })
  assert.deepEqual(data, { status: 'read', text: '{"results":[{"value":"right"}]}' })
  assert.equal(calls, 3)
  assert.deepEqual(delays, [300, 2000])
})

test('Do not repeat an empty or ambiguous geography result, malformed response, denial or removal', async (t) => {
  let calls = 0
  let reply: Response
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    return reply
  })
  for (const source of ['place', 'district'] as const) {
    const field = source === 'place' ? 'features' : 'results'
    const rejected = [
      new Response('{"error":'),
      Response.json(null),
      Response.json({ [field]: {} }),
      Response.json({ error: { code: 200 }, [field]: [] }),
      Response.json({ error: { code: 403 }, [field]: [{}] }),
      Response.json({ error: { code: '500' } }),
      new Response(null, { status: 410 }),
      new Response(null, { status: 302 }),
    ]
    for (reply of rejected) assert.equal((await publicRead(url, source, never)).status, 'invalid')
    for (const rows of [[], [{}, {}]]) {
      reply = Response.json({ [field]: rows })
      assert.equal((await publicRead(url, source, never)).status, 'read')
    }
    assert.equal(calls, rejected.length + 2)
    calls = 0
  }
})

test('Census limits, long deferrals and outages fail closed within the shared time budget', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    if (++calls === 1) return Response.json({ features: [], b: 'é'.repeat(16001) })
    if (calls === 2)
      return Response.json({ error: { code: 429 } }, { headers: { 'Retry-After': '120' } })
    return Response.json({ error: { code: 500 } })
  })
  assert.equal((await publicRead(url, 'place', never)).status, 'invalid')
  assert.equal((await publicRead(url, 'district', never)).status, 'unavailable')
  assert.equal(calls, 2)
  assert.equal((await publicRead(url, 'district', async () => {})).status, 'unavailable')
  assert.equal(calls, 5)
})
