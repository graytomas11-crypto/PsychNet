import assert from 'node:assert/strict'
import test from 'node:test'
import type { JSONReport } from '@playwright/test/reporter'
import { cases, sourceLocations, sourceProblems, verifySuite } from '../scripts/ci/suite'
import { deliver, summarize, type Jobs } from '../scripts/ci/notify'
import { bundled } from '../scripts/updates/check'
import { parseUpdates, newest } from '../lib/updates'

const at = '2026-12-25T12:00:00.000Z'
const revision = 'b'.repeat(40)
const before = 'a'.repeat(40)
const tag = 'https://psychnet.graysontomas.chatgpt.site live ' + at

function sample() {
  const specs = cases.map(({ file, title }, index) => ({
    file,
    title,
    line: index + 1,
    ok: true,
    tests: [
      {
        annotations: [
          { type: 'host protection', description: '1 verified and blocked' },
          ...(index === 14 ? [{ type: 'publication', description: tag }] : []),
        ],
        expectedStatus: 'passed',
        status: 'expected',
        results: [{ retry: 0, status: 'passed', errors: [] }],
      },
    ],
  }))
  return {
    suites: [{ specs }],
    errors: [],
    stats: { expected: 19, unexpected: 0, skipped: 0, flaky: 0 },
    config: { workers: 1, forbidOnly: true, maxFailures: 0, projects: [{ repeatEach: 1, retries: 0 }] },
  } as unknown as JSONReport
}

test('The daily browser contract requires all 19 named results, once, from the correct host, mode and publication', () => {
  const r = sample()
  const result = verifySuite(r, 'chat', 'live', at)
  assert.equal(result.ok, true)
  assert.equal(result.blocks, 19)
  assert.equal(verifySuite(r, 'pages', 'live', at).ok, false)
  assert.equal(verifySuite(r, 'chat', 'snapshot', at).ok, false)
  assert.equal(verifySuite(r, 'chat', 'live', at + '0').ok, false)
  const variants: ((r: JSONReport) => void)[] = [
    (r) => r.suites[0].specs.pop(),
    (r) => r.suites[0].specs.push(r.suites[0].specs[0]),
    (r) => (r.suites[0].specs[1].title = cases[0].title),
    (r) => (r.suites[0].specs[5].tests[0].expectedStatus = 'failed'),
    (r) => (r.suites[0].specs[3].tests[0].results[0].retry = 1),
    (r) => (r.suites[0].specs[4].tests[0].results[0].status = 'skipped'),
    (r) => (r.suites[0].specs[7].tests[0].annotations = []),
    (r) => r.suites[0].specs[14].tests[0].annotations.pop(),
    (r) => (r.stats.flaky = 1),
    (r) => (r.stats.skipped = 1),
    (r) => (r.config.projects[0].retries = 1),
    (r) => (r.config.forbidOnly = false),
    (r) => (r.config.maxFailures = 1),
    (r) => r.errors.push({ message: 'interrupted' }),
  ]
  for (const alter of variants) {
    const copy = sample()
    alter(copy)
    assert.equal(verifySuite(copy, 'chat', 'live', at).ok, false)
  }
})

test('A failed test surfaces its name and source line without including raw page errors', () => {
  const r = sample()
  r.suites[0].specs[1].tests[0].results[0].errors.push({ message: 'sensitive example URL' })
  const result = verifySuite(r, 'chat', 'live', at)
  assert.equal(result.passed, 18)
  assert.match(result.rows[1].status, /browser.spec.ts line 2/)
  assert.doesNotMatch(JSON.stringify(result), /sensitive/)
})

const keys = ['pages_snapshot', 'pages_live', 'chat_snapshot', 'chat_live']
function jobs(): Jobs {
  const output = JSON.stringify({
    at,
    revision,
    blocks: 0,
    problems: [],
    locations: [],
    failedCases: [],
    ok: true,
    passed: 19,
  })
  return {
    refresh: { result: 'success', outputs: { previous: before, revision, missing: '0' } },
    retry: { result: 'skipped', outputs: {} },
    last_attempt: { result: 'skipped', outputs: {} },
    browser: { result: 'success', outputs: Object.fromEntries(keys.map((key) => [key, output])) },
  }
}
test('Coverage requires all four results and the final revision after optional source recovery', () => {
  const run = jobs()
  assert.equal(summarize(run, true).failed, false)
  for (const k of keys) {
    const copy = jobs()
    delete copy.browser.outputs[k]
    assert.equal(summarize(copy, true).failed, true)
  }
  run.refresh.outputs.missing = '3'
  run.refresh.outputs.revision = 'c'.repeat(40)
  assert.equal(summarize(run, true).failed, true)
  run.retry = { result: 'success', outputs: { revision, missing: '0' } }
  assert.equal(summarize(run, true).failed, false)
  run.retry.outputs.missing = '1'
  assert.equal(summarize(run, true).failed, true)
  run.last_attempt = { result: 'success', outputs: { revision, missing: '0' } }
  assert.equal(summarize(run, true).failed, false)
  run.last_attempt.outputs.missing = '1'
  assert.equal(summarize(run, true).failed, true)
})

test('Recovery cannot hide a failed setup, missing update, malformed report, changed date or incomplete run', () => {
  for (const key of ['browser', 'refresh', 'retry', 'last_attempt'] as const) {
    const run = jobs()
    run[key].result = 'failure'
    assert.equal(summarize(run, true).failed, true)
  }
  const run = jobs()
  run.refresh.outputs = { previous: revision }
  assert.equal(summarize(run, false).failed, false)
  assert.equal(summarize(run, true).failed, true)
  const original = JSON.parse(run.browser.outputs.chat_live)
  for (const change of [
    { passed: 18 },
    { at: '2026-12-25T12:01:00.000Z' },
    { ok: false },
    { revision: before },
    { problems: ['laws'] },
    { problems: ['@untrusted'] },
  ]) {
    run.browser.outputs.chat_live = JSON.stringify({ ...original, ...change })
    const result = summarize(run, false)
    assert.equal(result.failed, true)
    assert.doesNotMatch(result.summary, /@untrusted/)
  }
  run.browser.outputs.chat_live = '{'
  assert.equal(summarize(run, false).failed, true)
})

test('Retained source dates, stale data and unresolved readings trigger an alert independently of the UI', async () => {
  const d = parseUpdates(await bundled())
  const now = Date.parse(newest(d))
  const unchanged = sourceProblems(d, d, false, now)
  assert.deepEqual(unchanged, ['bills', 'federal', 'laws', 'research'])
  assert.deepEqual(sourceProblems(d, undefined, false, now + 3 * 86400000), unchanged)
  d.research.audit.status = 'stale'
  d.bills.states.OR.status = 'partial'
  d.federal.status = 'unavailable'
  d.laws.states.AL.sources[0].retryable = true
  assert.deepEqual(sourceProblems(d, undefined, false, now), unchanged)
})

test('A single owner-assigned incident receives follow-ups and recovery. Human issues are never changed.', async () => {
  const calls: { path: string; method: string; data?: object }[] = []
  const open: object[] = []
  const fake = async <T>(path: string, method = 'GET', data?: object): Promise<T> => {
    calls.push({ path, method, data })
    if (method === 'GET') return open as T
    if (path === '') {
      const issue = {
        ...data,
        user: { login: 'github-actions[bot]' },
        number: 42,
        state: 'open',
        assignees: [{ login: 'graytomas11-crypto' }],
      }
      open.push(issue)
      return issue as T
    }
    return { state: 'closed' } as T
  }
  assert.equal(await deliver(fake, '', 'run', 'recovery'), undefined)
  assert.equal(calls.length, 1)
  await deliver(fake, 'failure details', 'run', 'failure')
  const first = calls.at(-1)!
  assert.equal(first.path, '')
  assert.match(JSON.stringify(first.data), /@graytomas11-crypto/)
  assert.deepEqual((first.data as { assignees: string[] }).assignees, ['graytomas11-crypto'])
  open.unshift({ ...open[0], number: 41, user: { login: 'someone-else' } })
  open.unshift({ ...open[1], number: 40, pull_request: {} })
  await deliver(fake, 'still failing', 'run2', 'failure')
  assert.equal(calls.at(-1)!.path, '/42/comments')
  await deliver(fake, 'healthy', 'run3', 'recovery')
  assert.equal(calls.at(-1)!.path, '/42')
  assert.equal(calls.at(-1)!.method, 'PATCH')
  assert.equal(calls.filter((c) => c.path === '').length, 1)
  await deliver(fake, 'test', 'run4', 'test')
  assert.match(JSON.stringify(calls.at(-2)!.data), /delivery test/)
  assert.equal(calls.at(-1)!.method, 'PATCH')
  await assert.rejects(
    deliver(
      async () => {
        throw Error('delivery failed')
      },
      '',
      'run',
      'failure',
    ),
    /delivery failed/,
  )
})

test('Owner alerts name failed checks using only the trusted 19-case list', () => {
  const run = jobs()
  const current = JSON.parse(run.browser.outputs.chat_live)
  for (const [indexes, valid] of [
    [[14, 1], true],
    [[-1, 14], false],
    [[1, 19], false],
    [[1, 1], false],
    [['@external', 2], false],
    [[2], false],
  ] as const) {
    run.browser.outputs.chat_live = JSON.stringify({
      ...current,
      ok: false,
      passed: 17,
      failedCases: indexes,
    })
    const { failed, summary } = summarize(run, true)
    assert.equal(failed, true)
    assert.equal(summary.includes(cases[14].title), valid)
    assert.equal(summary.includes(cases[1].title), valid)
    assert.doesNotMatch(summary, /@external/)
  }
})

test('Source alerts link directly to reviewed jurisdictions and deduplicate documents and suites', async () => {
  const data = parseUpdates(await bundled())
  const now = Date.parse(newest(data))
  for (const doc of data.laws.states.WI.sources) {
    doc.status = 'stale'
    doc.title = '@untrusted'
  }
  data.bills.states.DC.status = 'partial'
  data.bills.states.US.status = 'unavailable'
  const locations = sourceLocations(data, now)
  assert.equal(locations.filter((k) => k === 'laws/Wisconsin').length, 1)
  assert.ok(locations.includes('bills/District of Columbia'))
  assert.ok(locations.includes('bills/U.S. Congress'))
  const run = jobs()
  for (const k of keys) {
    run.browser.outputs[k] = JSON.stringify({
      ...JSON.parse(run.browser.outputs[k]),
      problems: ['laws', 'bills'],
      locations,
    })
  }
  const { failed, summary } = summarize(run, true)
  assert.equal(failed, true)
  assert.equal(summary.split('?view=laws&state=WI)').length, 2)
  assert.match(summary, /view=bills&state=DC\)/)
  assert.match(summary, /view=bills&state=US\)/)
  assert.doesNotMatch(summary, /@untrusted/)
})

test('Unknown, injected, repeated and missing alert locations cannot produce a trusted report', () => {
  const run = jobs()
  const clean = JSON.parse(run.browser.outputs.pages_live)
  for (const locations of [
    undefined,
    {},
    ['@untrusted'],
    ['laws/Wisconsin', 'laws/Wisconsin'],
    ['laws/U.S. Congress'],
    ['bills/Ohio](https://example.org)'],
    [1],
  ]) {
    run.browser.outputs.pages_live = JSON.stringify({ ...clean, locations })
    const result = summarize(run, true)
    assert.equal(result.failed, true)
    assert.match(result.summary, /Missing report/)
    assert.doesNotMatch(result.summary, /@untrusted|example\.org/)
  }
})

test('A failed site document logs a bounded HTTP status and the fixed host without hiding the failure', () => {
  for (const site of ['chat', 'pages'] as const) {
    for (const value of [
      '403',
      '503',
      '200',
      '999',
      '429\n::warning::private',
      '500 https://example.test/path',
    ]) {
      const report = sample()
      const first = report.suites[0].specs[0].tests[0]
      first.annotations.push({ type: 'site document status', description: value })
      first.results[0].errors.push({ message: 'Request included private details' })
      const result = verifySuite(report, site, 'live', at)
      assert.equal(result.ok, false)
      assert.doesNotMatch(result.rows[0].status, /example|private|warning/)
      if (value === '403' || value === '503') {
        const host =
          site === 'chat' ? 'psychnet.graysontomas.chatgpt.site' : 'graytomas11-crypto.github.io'
        assert.equal(result.rows[0].status, `HTTP ${value} on ${host} at browser.spec.ts line 1`)
      } else assert.equal(result.rows[0].status, 'Failed at browser.spec.ts line 1')
    }
  }
})

test('A homepage retry never excuses a later failure, a missing host guard or a repeated test', () => {
  const report = sample()
  const entry = report.suites[0].specs[0].tests[0]
  entry.annotations.push({ type: 'homepage retry', description: '503' })
  const verify = () => verifySuite(report, 'chat', 'live', at)
  assert.equal(verify().ok, true)
  assert.deepEqual(verify().homepageRetries, [503])
  entry.results[0].errors.push({ message: 'Unexpected page errors or network requests' })
  assert.match(verify().rows[0].status, /Browser guard at/)
  assert.equal(verify().ok, false)
  entry.results[0].errors[0].message =
    'Every host security request must be script-attributed and blocked by the test'
  assert.match(verify().rows[0].status, /Unconfirmed host block at/)
  assert.equal(verify().ok, false)
  entry.annotations.push({ type: 'site document status', description: '403' })
  assert.match(verify().rows[0].status, /HTTP 403 on psychnet/)
  entry.results[0].errors.pop()
  entry.annotations.pop()
  entry.results.push(entry.results[0])
  assert.equal(verify().ok, false)
  entry.results.pop()
  entry.annotations.shift()
  assert.equal(verify().ok, false)
  assert.equal(verify().rows[0].status, 'Missing protection evidence')
  for (const description of ['403', '503\nhidden', '503 arbitrary', 'https://private.invalid/']) {
    entry.annotations = [{ type: 'homepage retry', description }]
    assert.equal(verify().rows[0].status, 'Invalid homepage retry evidence')
    assert.deepEqual(verify().homepageRetries, [])
  }
})
