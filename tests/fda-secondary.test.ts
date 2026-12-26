import { test } from 'node:test'
import assert from 'node:assert/strict'
import { screenDatabase } from '../scripts/updates/fda-secondary'

const now = Date.parse('2026-12-26')
const products = [
  'ApplNo\tProductNo\tForm\tStrength\tReferenceDrug\tDrugName\tActiveIngredient\tReferenceStandard',
  '211243\t001\tSPRAY\t28MG\t1\tSPRAVATO\tESKETAMINE HYDROCHLORIDE\t1',
  '221337\t001\tGAS\tN/A\t0\tMEDICAL AIR, USP\t\t0',
  Array.from({ length: 51000 }, (_, i) => 300000 + i + '\t001\tTEST\t0\t0\tExample\tA\t0').join(
    '\r\n',
  ),
  '761499\t002\tTEST\t0\t0\tCOMP360\tLYSERGIDE D-TARTRATE\t0',
  '',
].join('\r\n')
const submissions = [
  'ApplNo\tSubmissionClassCodeID\tSubmissionType\tSubmissionNo\tSubmissionStatus\tSubmissionStatusDate\tSubmissionsPublicNotes\tReviewPriority',
  '211243\t9\tORIG\t1\tAP\t2019-03-05 00:00:00\t\tPRIORITY',
  '761499\t1\tORIG\t1\tTA\t2026-12-25 00:00:00\t\t',
  Array.from(
    { length: 190000 },
    (_, i) => 300000 + i + '\t1\tORIG\t1\tAP\t2026-12-18 00:00:00\t\t',
  ).join('\r\n'),
  '',
].join('\r\n')

test('Direct FDA tables forward brand and ingredient names separately and date approved actions only', () => {
  const names: string[] = []
  const result = screenDatabase(products, submissions, (s) => names.push(s), now)
  assert.equal(result.latestReport, '2026-12-18')
  assert.equal(new URL(result.reportUrl).hostname, 'www.fda.gov')
  assert.ok(names.includes('COMP360') && names.includes('LYSERGIDE D-TARTRATE'))
  assert.equal(names.filter((n) => n === 'Example').length, 1)
})
test('Truncation, duplicate products, missing ingredients or missing control leave no partial signals', () => {
  const names: string[] = []
  const read = (s: string) => names.push(s)
  assert.throws(() => screenDatabase(products.slice(0, -2), submissions, read, now), /Incomplete/)
  assert.throws(
    () => screenDatabase(products.replace('300000', '211243'), submissions, read, now),
    /Invalid/,
  )
  assert.throws(
    () => screenDatabase(products.replace('ESKETAMINE HYDROCHLORIDE', ''), submissions, read, now),
    /Invalid/,
  )
  assert.throws(
    () => screenDatabase(products.replace('SPRAVATO', 'none'), submissions, read, now),
    /Missing control/,
  )
  assert.deepEqual(names, [])
})
test('Stale or malformed direct FDA submission records are rejected', () => {
  const names: string[] = []
  const read = (s: string) => names.push(s)
  assert.throws(
    () => screenDatabase(products, submissions, read, Date.parse('2027-02-01')),
    /stale/,
  )
  assert.throws(
    () => screenDatabase(products, submissions.replace('2019-03-05', 'non-date'), read, now),
    /Invalid/,
  )
  assert.deepEqual(names, [])
})
