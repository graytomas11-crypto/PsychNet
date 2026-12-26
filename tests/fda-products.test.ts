import { test } from 'node:test'
import assert from 'node:assert/strict'
import { screenProducts } from '../scripts/updates/fda-products'

const exportDate = '2026-12-25'
const now = Date.parse('2026-12-26')
const count = 29000
const url = 'https://download.open.fda.gov/drug/drugsfda/drug-drugsfda-0001-of-0001.json.zip'
const manifest = {
  export_date: exportDate,
  total_records: count,
  partitions: [{ file: url, records: count }],
}
function product(number: string, brand: string, ingredient: string) {
  return { product_number: number, brand_name: brand, active_ingredients: [{ name: ingredient }] }
}
// Share the immutable product fixtures so even a minimum-size catalog stays small.
function fixture() {
  const sample = [product('001', 'Example', 'A'), product('002', 'Other', 'B')]
  const results = Array.from({ length: count }, (_, i) => ({
    application_number: 'ANDA' + String(i).padStart(6, '0'),
    products: sample,
  })) as {
    application_number: string
    products?: ReturnType<typeof product>[]
    submissions?: { submission_status_date: string }[]
  }[]
  results[0] = {
    application_number: 'NDA211243',
    products: [product('001', 'SPRAVATO', 'ESKETAMINE HYDROCHLORIDE')],
    submissions: [{ submission_status_date: '20261218' }],
  }
  delete results[1].products
  return { meta: { last_updated: exportDate, results: { total: count } }, results }
}
function monthly(name = 'SAMPLE', ingredient = 'EXAMPLE') {
  return `<h4>All Approvals and Tentative Approvals<br />December 2026</h4>
   <table summary="FDA Approved Drug Products">
   <thead><tr><th>Approval Date</th><th>Drug Name</th><th>Submission</th><th>Active Ingredients</th><th>Company</th></tr></thead>
   <tbody><tr><td>12/22/2026</td><td><a>${name}<br />NDA #100002</a></td>
   <td>ORIG-1</td><td>${ingredient}</td><td>EXAMPLE</td><td></td><td>Tentative Approval</td></tr></tbody></table>`
}

test('FDA scan reports distinct coverage dates and missing product data, with no inferred approval', async () => {
  const result = await screenProducts(
    manifest,
    async (file) => {
      assert.equal(file, url)
      return fixture()
    },
    async () => monthly(),
    now,
  )
  assert.equal(result.applications, count)
  assert.equal(result.products, 2 * count - 3)
  assert.equal(result.missing, 1)
  assert.equal(result.asOf, exportDate)
  assert.equal(result.latestSubmission, '2026-12-18')
  assert.equal(result.latestReport, '2026-12-22')
  assert.equal(result.lsd, false)
  assert.equal(result.psilocybin, false)
})
test('A compound alias in a late product row or monthly action is a candidate only', async () => {
  const part = fixture()
  part.results[count - 1].products = [product('001', 'Test', 'LYSERGIDE D-TARTRATE')]
  const result = await screenProducts(
    manifest,
    async () => part,
    async () => monthly('COMP-360'),
    now,
  )
  assert.equal(result.lsd, true)
  assert.equal(result.psilocybin, true)
  const second = await screenProducts(
    manifest,
    async () => fixture(),
    async () => monthly('MM120', 'PSILOCYBIN'),
    now,
  )
  assert.equal(second.lsd, true)
  assert.equal(second.psilocybin, true)
})
test('FDA metadata must be recent, complete and restricted to approved downloads', async () => {
  const deny = async () => assert.fail('unexpected request')
  for (const bad of [
    { ...manifest, export_date: '2026-12-27' },
    { ...manifest, export_date: '2026-10-01' },
    { ...manifest, total_records: count + 1 },
    { ...manifest, partitions: [{ file: 'https://example.com', records: count }] },
  ])
    await assert.rejects(screenProducts(bad, deny, deny, now), /FDA/)
  const part = fixture()
  part.results.pop()
  await assert.rejects(
    screenProducts(manifest, async () => part, deny, now),
    /Incomplete FDA partition/,
  )
})
test('FDA data must pass the known control, uniqueness and ingredient checks', async () => {
  const part = fixture()
  part.results[0].products = [product('001', 'Example', 'Other')]
  const run = () =>
    screenProducts(
      manifest,
      async () => part,
      async () => monthly(),
      now,
    )
  await assert.rejects(run(), /Incomplete or stale/)
  part.results[1].products = [product('001', 'Test', 'A'), product('001', 'Other', 'B')]
  await assert.rejects(run(), /Repeated FDA product/)
  delete part.results[1].products
  part.results[1].application_number = part.results[0].application_number
  await assert.rejects(run(), /Repeated FDA application/)
  part.results[0].products = [
    { product_number: '001', brand_name: 'Example' } as ReturnType<typeof product>,
  ]
  await assert.rejects(run(), /Missing FDA active ingredient/)
})
test('FDA month rollover checks the earlier report and accepts a new month without an action yet', async () => {
  const months: string[] = []
  const empty = monthly()
    .replace('December 2026', 'January 2027')
    .replace(/<tbody>[\s\S]*<\/tbody>/, '')
  const r = await screenProducts(
    manifest,
    async () => fixture(),
    async (url) => {
      months.push(url)
      return months.length === 1 ? monthly() : empty
    },
    Date.parse('2027-01-02'),
  )
  assert.equal(months.length, 2)
  assert.match(months[1], /Month=1&reportSelectYear=2027$/)
  assert.equal(r.latestReport, '2026-12-22')
  await assert.rejects(
    screenProducts(
      manifest,
      async () => fixture(),
      async () => '<html>Try again</html>',
      now,
    ),
    /Missing FDA monthly/,
  )
})

test('A blocked monthly viewer requires verified FDA tables and still reports candidates', async () => {
  const latestReport = '2026-12-18'
  const reportUrl = 'https://www.fda.gov/drugs/drug-approvals-and-databases/drugsfda-data-files'
  const blocked = async () => 'Access error'
  const run = (
    backup: (read: (name: string) => void) => Promise<{ latestReport: string; reportUrl: string }>,
  ) => screenProducts(manifest, async () => fixture(), blocked, now, backup)
  const direct = await run(async (read) => {
    read('MM120')
    return { latestReport, reportUrl }
  })
  assert.equal(direct.directDatabase, true)
  assert.equal(direct.reportUrl, reportUrl)
  assert.equal(direct.lsd, true)
  assert.equal(direct.psilocybin, false)
  await assert.rejects(
    run(async () => ({ latestReport: '2026-12-17', reportUrl })),
    /Outdated/,
  )
  await assert.rejects(
    run(async () => {
      throw Error('both failed')
    }),
    /both failed/,
  )
})
