import test from 'node:test'
import assert from 'node:assert/strict'
import { bundled } from '../scripts/updates/check'
import { feeds, newest, parseUpdates } from '../lib/updates'
import { movesBackward, sourceCSV, sourceIssues, sourceRows } from '../lib/source-health'

test('Source health counts independent checks and distinguishes agency guides', async () => {
  const data = parseUpdates(await bundled())
  const now = Date.parse(newest(data))
  const rows = sourceRows(data, now)
  for (const [kind, expect] of Object.entries({
    'Legal document': 78,
    'Agency guide': 5,
    Legislature: 52,
    'Schedule entry': 10,
    'Literature search': 10,
    'Publication notices': 1,
  })) {
    assert.equal(rows.filter((r) => r.kind === kind).length, expect)
  }
  assert.deepEqual(sourceIssues(data, now), [])
  assert.ok(rows.every((r) => !r.review && r.url.startsWith('https://')))
  const doc = data.laws.states.AL.sources.find((d) => d.guide)!
  doc.guide!.status = 'stale'
  assert.deepEqual(sourceIssues(data, now), ['laws'])
  assert.equal(sourceRows(data, now).filter((r) => r.review)[0].kind, 'Agency guide')
  assert.deepEqual(sourceIssues(data, now + 49 * 3600000).sort(), [...feeds].sort())
})

test('A later check in another feed cannot conceal an older publication', async () => {
  const data = parseUpdates(await bundled())
  assert.equal(movesBackward(data, data), false)
  for (const key of feeds) {
    const incoming = structuredClone(data)
    for (const name of feeds)
      incoming[name].checkedAt = new Date(
        Date.parse(data[name].checkedAt!) + (name === key ? -1 : 1) * 3600000,
      ).toISOString()
    assert.equal(movesBackward(incoming, data), true)
  }
  const older = structuredClone(data)
  older.federal.asOf = '2000-01-01'
  assert.equal(movesBackward(older, data), true)
})

test('The public log labels snapshots, preserves citations and neutralizes spreadsheet formulas', async () => {
  const data = parseUpdates(await bundled())
  const rows = sourceRows(data, Date.parse(newest(data)))
  const csv = sourceCSV(rows, true)
  assert.equal(csv.trimEnd().split('\r\n').length, rows.length + 1)
  for (const item of rows) assert.ok(csv.includes(item.url.replaceAll('"', '""')))
  for (const prefix of ['=', '+', '-', '@', '＝', '＋', '－', '＠']) {
    const row = { ...rows[0], label: '\r\n  ' + prefix + 'unsafe,"title"' }
    const text = sourceCSV([row], false)
    assert.ok(text.includes("'" + prefix + 'unsafe,""title""'))
    assert.match(text, /"Saved snapshot"/)
    assert.equal(text.trimEnd().split('\n').length, 2)
  }
})
