import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { modelFile, modelFiles } from '../lib/ai/model-files'

const base = 'https://example.org/PsychNet/ai/v1/'
const vocab = readFileSync('data/ai/vocab.txt')
const signal = new AbortController().signal
const noRetry = async () => assert.fail('Unexpected retry')

test('The browser accepts only the exact release files and sends no credentials or referrer', async (t) => {
  const names = Object.keys(modelFiles) as (keyof typeof modelFiles)[]
  const requests: { url: string; init: RequestInit }[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push({ url, init })
    const file = url.slice(base.length)
    return new Response(
      readFileSync((file.endsWith('.wasm') ? 'node_modules/onnxruntime-web/dist/' : 'data/ai/') + file),
    )
  })
  for (const name of names) {
    const data = await modelFile(base, name, signal, noRetry)
    assert.equal(data.byteLength, modelFiles[name].size)
  }
  await assert.rejects(modelFile(base, '../other' as 'vocab.txt', signal, noRetry))
  assert.deepEqual(
    requests.map((r) => r.url),
    names.map((name) => base + name),
  )
  for (const { init } of requests) {
    assert.equal(init.credentials, 'omit')
    assert.equal(init.method, 'GET')
    assert.equal(init.mode, 'same-origin')
    assert.equal(init.referrerPolicy, 'no-referrer')
    assert.equal(init.redirect, 'error')
    assert.equal(init.signal, signal)
  }
})

test('Interrupted headers, bodies and temporary errors recover from the exact same model URL once', async (t) => {
  let failure: number = 0
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    calls.push(url)
    if (calls.length % 2 === 0) return new Response(vocab)
    if (!failure) throw Error('Connection reset')
    if (failure === 200)
      return new Response(
        new ReadableStream({
          start(c) {
            c.error(Error('Dropped body'))
          },
        }),
      )
    return new Response(null, {
      status: failure,
      headers: failure === 429 ? { 'Retry-After': '2' } : {},
    })
  })
  for (failure of [0, 200, 429, 503]) {
    const waits: number[] = []
    const data = await modelFile(base, 'vocab.txt', signal, async (n) => {
      waits.push(n)
    })
    assert.deepEqual(Buffer.from(data), vocab)
    assert.deepEqual(waits, [failure === 429 ? 2000 : 300])
  }
  assert.deepEqual(calls, Array(8).fill(base + 'vocab.txt'))
})

test('The model rejects wrong bytes, short and oversized files, redirects, partial or permanent responses and long deferrals', async (t) => {
  const bad = Buffer.from(vocab)
  bad[0] ^= 1
  const redirected = new Response(vocab)
  Object.defineProperty(redirected, 'redirected', { value: true })
  const replies = [
    new Response(bad),
    new Response(vocab.subarray(1)),
    new Response(Buffer.concat([vocab, Buffer.from('x')])),
    redirected,
    new Response(null, { status: 404 }),
    new Response(vocab, { status: 206 }),
    new Response(null, { status: 429, headers: { 'Retry-After': '60' } }),
    new Response(null, { status: 503, headers: { 'Retry-After': 'invalid' } }),
  ]
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => replies[calls++])
  for (let i = 0; i < replies.length; i++)
    await assert.rejects(modelFile(base, 'vocab.txt', signal, noRetry))
  assert.equal(calls, replies.length)
})

test('No third model download or retry of a cancelled request', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    throw Error('offline')
  })
  await assert.rejects(modelFile(base, 'vocab.txt', signal, async () => {}))
  assert.equal(calls, 2)
  const c = new AbortController()
  await assert.rejects(modelFile(base, 'vocab.txt', c.signal, async () => c.abort()))
  assert.equal(calls, 3)
  await assert.rejects(modelFile(base, 'vocab.txt', c.signal, noRetry))
  assert.equal(calls, 3)
})
