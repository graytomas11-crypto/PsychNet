import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bundled } from '../scripts/updates/check'
import { parseUpdates } from '../lib/updates'
import {
  mergeBills,
  pendingBills,
  recoveryRows,
  retryTime,
  type BillFeed,
} from '../scripts/updates/bills'

const read = (): BillFeed => JSON.parse(readFileSync('public/updates/bills.json', 'utf8'))
const later = (time: string) => new Date(Date.parse(time) + 60000).toISOString()
function fixture() {
  const feed = read()
  const ca = feed.states.CA
  const records = ca.items.slice(0, 3)
  const rows = records.map((b) => ({ code: 'CA', id: b.id, session: b.session }))
  ca.status = 'partial'
  ca.candidates = rows.length
  ca.pending = records.slice(0, 2).map((b) => b.key)
  return { feed, ca, rows }
}

test('Only a fresh validated CSV can select which supplemental bill requests are retried', () => {
  const { feed, ca, rows } = fixture()
  assert.equal(pendingBills(feed), 1)
  const plan = recoveryRows(rows, ca, ca.sourceAt!, ca.scanned)
  assert.deepEqual(plan.queue, rows.slice(0, 2))
  assert.deepEqual(plan.items, ca.items.slice(2))
  for (const mismatch of [
    { sourceAt: later(ca.sourceAt!) },
    { scanned: ca.scanned + 1 },
    { pending: undefined },
    { candidates: 1 },
    { pending: ['untrusted'] },
    { pending: [ca.pending![0], ca.pending![0]] },
  ]) {
    const next = recoveryRows(rows, { ...ca, ...mismatch }, ca.sourceAt!, ca.scanned)
    assert.deepEqual(next.queue, rows)
    assert.equal(next.items.length, 0)
  }
})

test('Improved bill checks retain unaffected dates, keep partial checks open and reject regressions', () => {
  const { feed, ca } = fixture()
  const saved = structuredClone(feed)
  const next = structuredClone(feed)
  next.checkedAt = later(feed.checkedAt)
  next.states.CA.checkedAt = next.checkedAt
  next.states.NY.checkedAt = next.checkedAt
  for (const patch of [
    { status: 'stale' as const },
    { status: 'ok' as const, sourceAt: '1990-01-01T00:00:00Z', pending: undefined },
    { status: 'ok' as const, checkedAt: ca.checkedAt, pending: undefined },
    { pending: ['CA:unknown:AB1234'] },
    { pending: ca.pending },
    { scanned: 0, pending: undefined, status: 'ok' as const },
  ]) {
    const bad = structuredClone(next)
    Object.assign(bad.states.CA, patch)
    assert.equal(mergeBills(feed, bad), 0)
    assert.deepEqual(feed, saved)
  }
  next.states.CA.pending = ca.pending!.slice(0, 1)
  assert.equal(mergeBills(feed, next), 1)
  assert.equal(pendingBills(feed), 1)
  assert.equal(feed.states.NY.checkedAt, saved.states.NY.checkedAt)
  const done = structuredClone(feed)
  done.checkedAt = later(feed.checkedAt)
  done.states.CA.checkedAt = done.checkedAt
  done.states.CA.status = 'ok'
  delete done.states.CA.pending
  assert.equal(mergeBills(feed, done), 1)
  assert.equal(pendingBills(feed), 0)
  assert.equal(mergeBills(feed, next), 0)
})

test('Feed validation requires DC and Congress and rejects contradictory pending bill records', async () => {
  const data = parseUpdates(await bundled())
  for (const code of ['DC', 'US']) {
    const copy = structuredClone(data)
    delete copy.bills.states[code]
    assert.throws(() => parseUpdates(copy), /Missing legislature/)
  }
  const { feed, ca } = fixture()
  assert.doesNotThrow(() => parseUpdates({ ...data, bills: feed }))
  ca.status = 'ok'
  assert.throws(() => parseUpdates({ ...data, bills: feed }), /Inconsistent pending/)
  ca.status = 'partial'
  ca.pending = ['NY:unexpected:SB10']
  assert.throws(() => parseUpdates({ ...data, bills: feed }), /Inconsistent pending/)
})

test('Rate limits accept both Retry-After formats and default to a pause on bad input', () => {
  const t = Date.parse('2026-12-27T00:00:00Z')
  assert.equal(retryTime('95', t), t + 95000)
  assert.equal(retryTime('Sun, 27 Dec 2026 00:17:00 GMT', t), t + 1020000)
  for (const bad of [null, 'not a date', '0', '9'.repeat(512)])
    assert.equal(retryTime(bad, t), t + 60000)
})
