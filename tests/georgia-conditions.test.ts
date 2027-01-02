import { test } from 'node:test'
import assert from 'node:assert/strict'
import { actConditions, georgiaConditions } from '../scripts/updates/georgia-conditions'
import { bundled } from '../scripts/updates/check'
import { parseUpdates } from '../lib/updates'

const day = new Date().toISOString().slice(0, 10)
const date = new Date(day).toLocaleDateString('en-US', {
  timeZone: 'UTC',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
})
const [y, m, d] = day.split('-')
const clauses =
  'approved by the federal Food and Drug Administration under Section 505 of the federal Food, Drug, and Cosmetic Act, scheduled in accordance with its scheduling by the United States Drug Enforcement Administration, and listed in the federal Controlled Substances Act, 21 U.S.C. Section 812'
const text = [
  'House Bill 382 (AS PASSED HOUSE AND SENATE)',
  'SECTION 2. 18 16-13-25 (I) Lysergic acid diethylamide. Such term does not include a drug containing 21 lysergide tartrate that is ' +
    clauses +
    ';',
  'SECTION 3. 26 (N) Psilocybin. Such term does not include a drug containing crystalline polymorph 29 psilocybin that is ' +
    clauses +
    ';',
  'SECTION 4. other sections',
  'SECTION 8. 124 (a) Section 2 of this Act shall become effective only if a drug containing lysergide tartrate 125 is ' +
    clauses +
    '.',
  '129 (b) Section 3 of this Act shall become effective only if a drug containing crystalline 130 polymorph psilocybin is ' +
    clauses +
    '.',
  '134 SECTION 9.',
].join(' ')
const summary =
  'Act 476; HB 382 This Act changes 16-13-25, Effective July 1, 2026, except Sections 2 and 3, see 21 U.S.C. Section 812. Act 495;'
const usc =
  'Text contains those laws in effect through Public Law 119-162 (' +
  date +
  '), except for Public Law 119-155. §812. Schedules of controlled substances Schedule I (a) (9) Lysergic acid diethylamide. (15) Psilocybin. Schedule II (a)'
const read = async (url: string) =>
  url.includes('uscode.') ? usc : url.includes('general-statutes/') ? summary : text
const catalog = async () => ({
  asOf: day,
  latestSubmission: day,
  latestReport: day,
  directDatabase: false,
  reportUrl: 'https://www.accessdata.fda.gov/',
  applications: 30000,
  products: 52000,
  missing: 3,
  url: 'https://open.fda.gov/',
  lsd: false,
  psilocybin: false,
})
const xml =
  '<DIV5 N="1308" TYPE="PART"><HEAD>PART 1308—SCHEDULES OF CONTROLLED SUBSTANCES</HEAD>' +
  [11, 12, 13, 14, 15]
    .map(
      (n) =>
        '<DIV8 N="1308.' +
        n +
        '"><HEAD>Schedule ' +
        ['I', 'II', 'III', 'IV', 'V'][n - 11] +
        '.</HEAD>' +
        (n === 11
          ? [
              ['Lysergic acid diethylamide', '7315'],
              ['Psilocybin', '7437'],
              ['Ibogaine', '7260'],
              ['5-methoxy-N,N-dimethyltryptamine', '7431'],
              ['Dimethyltryptamine', '7435'],
              ['Mescaline', '7381'],
              ['3,4-methylenedioxymethamphetamine', '7405'],
            ]
              .map(([name, id]) => '<TR><TD>' + name + '</TD><TD>' + id + '</TD></TR>')
              .join('')
          : n === 13
            ? '<TR><TD>Ketamine and its isomers</TD><TD>7285</TD></TR>'
            : '') +
        '</DIV8>',
    )
    .join('') +
  '</DIV5>'
const raw = async (url: string) => {
  if (url.endsWith('/titles.json'))
    return JSON.stringify({ titles: [{ number: 21, up_to_date_as_of: day }] })
  if (url.includes('.xml?')) return xml
  const term = new URL(url).searchParams.get('conditions[term]')
  const range =
    'published from 01/01/2026 to ' +
    m +
    '/' +
    d +
    '/' +
    y +
    ', from Drug Enforcement Administration, and of type Rule'
  return term
    ? JSON.stringify({ description: "Documents matching '" + term + "', " + range, count: 0 })
    : JSON.stringify({
        description: 'Documents ' + range,
        count: 37,
        total_pages: 1,
        results: Array.from({ length: 37 }, () => ({
          title: 'Example',
          type: 'Rule',
          publication_date: day,
          agencies: [{ slug: 'drug-enforcement-administration' }],
        })),
      })
}

test('Both section 8 clauses and the exception to July 1 must survive extraction', () => {
  actConditions(text, summary)
  assert.throws(() =>
    actConditions(text.replace('Section 3 of this Act', 'Section 2 of this Act'), summary),
  )
  assert.throws(() =>
    actConditions(text.replace('scheduled in accordance', 'pending in accordance'), summary),
  )
  assert.throws(() => actConditions(text, summary.replace('except', 'including')))
  assert.throws(() => actConditions(text.replace('tartrate', 'salt'), summary))
})
test('A parent schedule does not activate either Georgia exception', async () => {
  const record = await georgiaConditions(read, raw, catalog)
  assert.equal(record.partial, false)
  assert.equal(record.url, 'https://www.legis.ga.gov/api/legislation/document/20252026/248539')
  assert.equal(record.citations[0].url, record.url + '#page=6')
  assert.equal(record.conditions.exception, 'Public Law 119-155')
  assert.equal(record.conditions.deaRules, 37)
  assert.equal(record.citations.length, 8)
  assert.equal('effectiveDate' in record.conditions, false)
})
test('One FDA or DEA signal requires review and cannot qualify the other product', async () => {
  const f = await georgiaConditions(read, raw, async () => ({ ...(await catalog()), lsd: true }))
  assert.equal(f.partial, true)
  assert.equal(f.conditions.lsd.fda, true)
  assert.deepEqual(f.conditions.psilocybin, { fda: false, dea: false, schedule: false })
  const r = await georgiaConditions(
    read,
    async (url) =>
      url.includes('psilocybin') ? (await raw(url)).replace('"count":0', '"count":1') : raw(url),
    catalog,
  )
  assert.equal(r.partial, true)
  assert.equal(r.conditions.psilocybin.dea, true)
  assert.equal(r.conditions.lsd.dea, false)
  const c = await georgiaConditions(
    read,
    async (url) =>
      url.includes('.xml?')
        ? xml.replace('</DIV5>', '<P>crystalline polymorph psilocybin</P></DIV5>')
        : raw(url),
    catalog,
  )
  assert.equal(c.partial, true)
  assert.equal(c.conditions.psilocybin.schedule, true)
})
test('Failed sources, incomplete queries and stale federal data cannot produce a clean check', async () => {
  await assert.rejects(
    georgiaConditions(
      read,
      async (url) => (url.includes('documents.json') ? '{"count":0}' : raw(url)),
      catalog,
    ),
  )
  await assert.rejects(
    georgiaConditions(
      read,
      async (url) => (url.includes('psilocybin') ? '{"count":0}' : raw(url)),
      catalog,
    ),
  )
  await assert.rejects(
    georgiaConditions(
      read,
      async (url) =>
        url.includes('titles.json') ? (await raw(url)).replace(day, '2020-09-01') : raw(url),
      catalog,
    ),
  )
  await assert.rejects(
    georgiaConditions(read, raw, async () => {
      throw Error('Unavailable')
    }),
  )
  await assert.rejects(
    georgiaConditions(async (url) => (url.includes('uscode.') ? 'captcha' : read(url)), raw, catalog),
  )
})
test('A Georgia review signal cannot be published with a checked status', async () => {
  const data = await bundled()
  const entry = data.laws.states.GA.sources.find((s: { resolver: string }) => s.resolver === 'GA382')
  assert.ok(entry?.conditions)
  entry.conditions.lsd.fda = true
  entry.status = 'ok'
  assert.throws(() => parseUpdates(data), /Georgia/)
  entry.status = 'partial'
  assert.doesNotThrow(() => parseUpdates(data))
  entry.citations[0].url = 'javascript:alert(1)'
  assert.throws(() => parseUpdates(data))
})
