import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allStates, slugs, parseUpdates, isWithdrawn, statusText } from '../lib/updates'
import { bundled, validateData } from '../scripts/updates/check'
import { entries } from '../scripts/updates/federal'

test('the release snapshot covers all 500 selections and links each state to dated records', async () => {
  const data = await validateData(await bundled())
  assert.equal(new Set(slugs).size, 10)
  assert.equal(new Set(allStates).size, 50)
  for (const slug of slugs) {
    assert.ok(data.research.compounds[slug].items.length)
    assert.ok(data.federal.compounds[slug].url.startsWith('https://www.ecfr.gov/'))
    for (const k of allStates) {
      const state = data.laws.states[k]
      assert.ok(state.sources.some((s) => s.checkedAt && s.url))
      assert.ok(data.bills.states[k].scanned)
      for (const r of state.sources.filter((r) => r.matches.includes(slug))) assert.ok(r.terms?.[slug])
    }
  }
})
test('rejects missing coverage, unsafe URLs and invalid dates before serving', async () => {
  const raw = await bundled()
  for (const mutate of [
    (a: typeof raw) => delete a.laws.states.AL,
    (a: typeof raw) => delete a.research.compounds.ayahuasca,
    (a: typeof raw) => delete a.bills.states.WY,
    (a: typeof raw) => (a.laws.states.OR.sources[0].url = 'javascript:alert(1)'),
    (a: typeof raw) => (a.federal.checkedAt = '2999-01-01T00:00:00.000Z'),
  ]) {
    const copy = structuredClone(raw)
    mutate(copy)
    assert.throws(() => parseUpdates(copy))
  }
})
test('distinguishes a stale, missing or partial record and flags expressions of concern', () => {
  const checkedAt = '2026-12-20T01:00:00Z'
  const now = Date.parse(checkedAt)
  assert.equal(statusText({ checkedAt, status: 'ok' }, now + 49 * 3600 * 1000), 'Last known data')
  assert.equal(statusText({ checkedAt, status: 'stale' }, now), 'Last known data')
  assert.equal(statusText({ checkedAt: null, status: 'ok' }, now), 'Unavailable')
  assert.equal(statusText({ checkedAt, status: 'partial' }, now), 'Partial check')
  assert.ok(isWithdrawn('Expression of Concern'))
  assert.ok(isWithdrawn('Retraction'))
  assert.ok(!isWithdrawn('Correction'))
})
test('federal parser requires all schedules and a matching code and name', () => {
  const row = (name: string, code: string) => '<TR><TD>' + name + '</TD><TD>' + code + '</TD></TR>'
  const xml = [11, 12, 13, 14, 15]
    .map(
      (n) =>
        '<DIV8 N="1308.' +
        n +
        '">' +
        (n === 11
          ? row('Psilocybin', '7437') +
            row('Lysergic acid diethylamide', '7315') +
            row('Dimethyltryptamine', '7435') +
            row('5-methoxy-N,N-dimethyltryptamine', '7431') +
            row('Ibogaine', '7260') +
            row('Mescaline', '1111')
          : n === 13
            ? row('Ketamine and its isomers', '7285')
            : '') +
        '</DIV8>',
    )
    .join('')
  const result = entries(xml)
  assert.equal(result.esketamine.schedule, 'III')
  assert.equal(result.ayahuasca.code, '7435')
  assert.equal(result.mescaline, undefined)
  assert.throws(() => entries(xml.split('<DIV8 N="1308.15"')[0]))
})
