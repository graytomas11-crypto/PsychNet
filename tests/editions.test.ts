import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkSource, checkEdition, lawText, type Source } from '../scripts/updates/laws'
import { resolveEdition } from '../scripts/updates/editions'
import statutes from '../data/statutes.json'
const absent = async () => {
  throw Error('unexpected request')
}
const co = statutes.CO[0]
const year = 2026
const toc = '<a href="/agencies/office-legislative-legal-services/2026-crs-titles-download">'
const index = '2026 CRS Titles for Download <a href="https://olls.info/crs/crs2026-title-18.htm">'
const contents = 'TITLE 18 CRIMINAL CODE 18-18-203 Psilocybin ' + 'x'.repeat(500000)
const coIndex = async (url: string) => (url.endsWith('download') ? index : toc)

test('Follow only the title linked from the Colorado index and reject earlier versions', async () => {
  const current = await checkSource(
    co,
    undefined,
    async (url) => {
      assert.equal(url, co.url)
      return contents
    },
    coIndex,
  )
  assert.equal(current.status, 'ok')
  assert.equal(current.edition, String(year))
  const newer = { ...current, edition: '2027', url: 'https://olls.info/crs/crs2027-title-18.htm' }
  const held = await checkSource(co, newer, async () => contents, coIndex)
  assert.equal(held.status, 'stale')
  assert.equal(held.checkedAt, newer.checkedAt)
  assert.equal(held.url, newer.url)
  await assert.rejects(
    resolveEdition(
      'CO',
      co,
      absent,
      async () => toc.replace('href="/', 'href="https://example.org/'),
      lawText,
    ),
    /Unknown Colorado/,
  )
  await assert.rejects(
    resolveEdition('CO', co, absent, async () => toc, lawText),
    /Unlisted/,
  )
})

test('Utah requires matching active chapter and effective date', async () => {
  const ut = statutes.UT[0]
  const html =
    "var versionDefault=\"C58-37_2026050620260701\"; ['C58-37_2026050620260701.html','Current Version','C58-37_2026050620260701']"
  const body =
    'Effective 7/1/2026 Chapter 37 Controlled Substances 58-37-101 psilocybin ' + 'x'.repeat(50000)
  const entry = await resolveEdition(
    'UT',
    ut,
    async () => body,
    async () => html,
    lawText,
  )
  assert.equal(entry.edition, '2026-07-01')
  assert.equal(entry.url, ut.url)
  await assert.rejects(
    resolveEdition('UT', ut, absent, async () => html.replace('Current', 'Future'), lawText),
    /No current/,
  )
  await assert.rejects(
    resolveEdition(
      'UT',
      ut,
      async () => body.replace('7/1', '7/2'),
      async () => html,
      lawText,
    ),
    /mismatch/,
  )
})

test('Connecticut rejects ambiguous indexes and incomplete or future rules', async () => {
  const ct = statutes.CT[0]
  const index =
    '"SubjectMatterDisplayTitle":"21a-243","SubjectMatterPdfGUID":"{C070229E-0000-C373-B432-8C31713B6892}"'
  const body =
    'Designation of Controlled Drugs Revised: 2026-5-13 Sec. 21a-243-18. psilocybin ketamine ' +
    'x'.repeat(16000)
  const read = await checkSource(
    ct,
    undefined,
    async () => body,
    async () => index,
  )
  assert.equal(read.url, ct.url)
  assert.equal(read.edition, '2026-05-13')
  await assert.rejects(
    resolveEdition('CT', ct, absent, async () => index + index.replace('C070', 'A070'), lawText),
    /Ambiguous/,
  )
  await assert.rejects(
    resolveEdition(
      'CT',
      ct,
      async () => body.replace('2026', '2099'),
      async () => index,
      lawText,
    ),
    /future/,
  )
})

test('Maryland excludes page chrome and rejects the other schedule', async () => {
  const law =
    '5&ndash;402. Schedule I consists of each controlled dangerous substance. (b) federal government ' +
    'x'.repeat(400)
  const read = async () => 'MDMA <div id="StatuteText"><html>' + law + '</html></div> ketamine'
  const first = await checkSource(statutes.MD[0], undefined, absent, read)
  assert.equal(first.status, 'ok')
  assert.deepEqual(first.matches, [])
  await assert.rejects(
    resolveEdition('MD3', statutes.MD[1], absent, read, lawText),
    /Unexpected Maryland/,
  )
})

test('New Mexico uses only approved permanent rule texts', async () => {
  const nm = statutes.NM[1]
  const html = '<a href="/publication/view/rules/9940/">7.35.3 NMAC Approved Rule</a>'
  const text =
    '7.35.3.4 DURATION: Permanent. 7.35.3.5 EFFECTIVE DATE: December 8, 2026. 7.35.3.28 26-2D-7'
  assert.equal(
    (
      await resolveEdition(
        'NM3',
        nm,
        async () => text,
        async () => html,
        lawText,
      )
    ).edition,
    '2026-12-08',
  )
  await assert.rejects(
    resolveEdition('NM3', nm, absent, async () => html.replace('Approved', 'Proposed'), lawText),
    /No approved/,
  )
  await assert.rejects(
    resolveEdition(
      'NM3',
      nm,
      async () => text.replace('Permanent', 'Emergency'),
      async () => html,
      lawText,
    ),
    /Wrong NM/,
  )
})

test('A guide cannot put a name into statutory matches or conceal an outage', async () => {
  const source: Source = {
    title: 'Law',
    url: 'https://example.org/law',
    kind: 'code',
    anchor: 'legal text',
    requires: ['chapter 1'],
    guide: { anchor: 'agency', url: 'https://example.org/guide', title: 'Guide' },
  }
  const legal = 'Legal text. Chapter 1. ' + 'x'.repeat(320)
  const guide = 'Agency. Esketamine. ' + 'x'.repeat(320)
  const read = await checkEdition(source, [], async (u) => (u === source.url ? legal : guide))
  assert.deepEqual(read.guide?.matches, ['esketamine'])
  assert.deepEqual(read.matches, [])
  assert.equal(read.status, 'ok')
  const interrupted = await checkEdition(source, [read], async (u) =>
    u === source.url ? legal : 'Unavailable',
  )
  assert.equal(interrupted.status, 'ok')
  assert.equal(interrupted.guide?.status, 'stale')
  assert.equal(interrupted.guide?.checkedAt, read.guide?.checkedAt)
  const swapped = await checkEdition(source, [read], async (u) =>
    u === source.url ? legal.replace('1', '2') : guide,
  )
  assert.equal(swapped.status, 'stale')
  assert.equal(swapped.guide?.status, 'partial')
})

test('The registry has distinct automatic checks and separates all five guides', () => {
  const rows: Source[] = Object.values(statutes).flat()
  const keys = rows.flatMap((r) => (r.resolver ? [r.resolver] : []))
  assert.equal(new Set(keys).size, keys.length)
  assert.equal(rows.filter((r) => r.guide).length, 5)
  assert.ok(!rows.some((r) => ['guidance', 'republication'].includes(r.kind)))
})
