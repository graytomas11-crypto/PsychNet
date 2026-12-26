import { test } from 'node:test'
import assert from 'node:assert/strict'
import { refreshFederal, retainFederal } from '../scripts/updates/federal'
import { retryFederal, pendingFederal } from '../scripts/updates/retry-laws'
import { govInfoUrl } from '../scripts/updates/govinfo'
import { readSchedule, type Read, type Federal } from '../scripts/updates/schedule'
import { bundled } from '../scripts/updates/check'
import { parseUpdates } from '../lib/updates'

const day = (daysAgo = 0) => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10)
const xml =
  '<DIV5 N="1308" TYPE="PART"><HEAD>PART 1308—SCHEDULES OF CONTROLLED SUBSTANCES</HEAD>' +
  ['I', 'II', 'III', 'IV', 'V']
    .map((roman, i) => {
      const rows =
        i === 0
          ? [
              ['Psilocybin', '7437'],
              ['3,4-methylenedioxymethamphetamine', '7405'],
              ['Lysergic acid diethylamide', '7315'],
              ['Ibogaine', '7260'],
              ['Dimethyltryptamine', '7435'],
              ['Mescaline', '7381'],
              ['5-methoxy-N,N-dimethyltryptamine', '7431'],
            ]
          : i === 2
            ? [['Ketamine, including its isomers', '7285']]
            : []
      return (
        '<DIV8 N="1308.' +
        (i + 11) +
        '" TYPE="SECTION"><HEAD>Schedule ' +
        roman +
        '.</HEAD>' +
        rows.map(([name, id]) => '<TR><TD>' + name + '</TD><TD>' + id + '</TD></TR>').join('') +
        '</DIV8>'
      )
    })
    .join('') +
  '</DIV5>'

const chapter = (part: string) =>
  '<DIV3 N="II" TYPE="CHAPTER"><HEAD>CHAPTER II—DRUG ENFORCEMENT ADMINISTRATION</HEAD>' +
  part +
  '</DIV3>'
const full = '<ECFR><DIV1 N="21" TYPE="TITLE">' + chapter(xml) + '</DIV1></ECFR>'
function bulk(text = xml, asOf = day()) {
  const date = new Date(asOf).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
    day: 'numeric',
  })
  const volumes = Array.from(
    { length: 9 },
    (_, i) =>
      '<ECFRBRWS><AMDDATE>' +
      date +
      '</AMDDATE><DIV1 N="' +
      (i + 1) +
      '" NODE="21:' +
      (i + 1) +
      '" TYPE="TITLE">' +
      (i === 8 ? chapter(text.replaceAll('<DIV8 N="', '<DIV8 N="§ ')) : '') +
      '</DIV1></ECFRBRWS>',
  )
  return (
    '<DLPSTEXTCLASS><HEADER><IDNO TYPE="title">21</IDNO></HEADER><TEXT><BODY>' +
    volumes.join('') +
    '</BODY></TEXT></DLPSTEXTCLASS>'
  )
}
const metadata = JSON.stringify({
  titles: [{ number: 21, up_to_date_as_of: day(), latest_amended_on: day() }],
})
const down = async (): Promise<never> => {
  throw Error('timeout')
}
const direct: Read = async (url) => (url.endsWith('titles.json') ? metadata : xml)
const backup =
  (data = bulk()): Read =>
  async (url) =>
    url === govInfoUrl ? data : down()
const agree = async () => ({ agrees: true, date: day(4) })
async function previous(): Promise<Federal> {
  const first = await refreshFederal(undefined, direct)
  return { ...first, checkedAt: day(1) + 'T00:01:00.000Z', asOf: day(1) }
}

test('Primary requires only the title metadata and the dated part. No retry for a successful record.', async () => {
  const calls: string[] = []
  const record = await refreshFederal(
    undefined,
    async (url) => {
      calls.push(url)
      return direct(url)
    },
    down,
  )
  assert.equal(record.source, 'ecfr')
  assert.equal(calls.length, 2)
  assert.ok(calls[1].endsWith('/title-21.xml?part=1308&chapter=II'))
  assert.equal(await retryFederal(record, down), record)
  assert.equal(pendingFederal(record), false)
})
test('Metadata outage recovers via fresh GPO XML. A dated DEA comparison cannot replace the legal date.', async () => {
  const last = await previous()
  const record = await refreshFederal(last, backup(), agree)
  assert.equal(record.source, 'govinfo')
  assert.equal(record.status, 'ok')
  assert.equal(record.asOf, day())
  assert.equal(record.deaCompared, day(4))
  assert.deepEqual(record.compounds, last.compounds)
  const noList = await refreshFederal(last, backup(), down)
  assert.equal(noList.status, 'ok')
  assert.equal(noList.deaCompared, undefined)
})
test('Part timeout and stale GovInfo use only Part 1308 of the full dated title', async () => {
  const r = await readSchedule(async (url) =>
    url.endsWith('titles.json')
      ? metadata
      : url === govInfoUrl
        ? bulk(xml, day(1))
        : url.endsWith('/title-21.xml')
          ? full
          : down(),
  )
  assert.equal(r.source, 'ecfr-title')
  assert.equal(r.xml, xml)
  assert.equal(Object.keys(r.compounds).length, 10)
})
test('Failed federal checks alone trigger retries. Total outage never advances or deletes data.', async () => {
  const last = await previous()
  const failed = await refreshFederal(last, down, down)
  assert.deepEqual(failed, retainFederal(last))
  assert.equal(pendingFederal(failed), true)
  assert.equal(await retryFederal(failed, down), failed)
  const retry = await retryFederal(failed, direct)
  assert.equal(retry.status, 'ok')
  assert.ok(retry.checkedAt! > last.checkedAt!)
  assert.equal(pendingFederal(retry), false)
  await assert.rejects(refreshFederal(undefined, down))
})
test('Bad backup, stale dates, mismatched names, missing isomer scope and conflicting schedules cannot publish as current', async () => {
  const last = await previous()
  for (const bad of [
    bulk(xml, day(2)),
    bulk(xml, day(18)),
    bulk(xml, day(-1)),
    bulk(xml.replace('1308.12', '1308.13')),
    bulk(xml.replace('Schedule IV.', 'Schedule I.')),
    bulk(xml.replace('Mescaline', 'Mescalinex')),
    bulk(xml.replace('isomers', 'salts')),
    bulk(xml.replace('7437', '7438')),
    bulk().slice(0, -10),
    '<html>Unavailable</html>',
  ]) {
    assert.deepEqual(await refreshFederal(last, backup(bad), agree), retainFederal(last))
  }
  assert.deepEqual(
    await refreshFederal(last, backup(), async () => ({ date: day(), agrees: false })),
    retainFederal(last),
  )
  last.compounds.psilocybin.schedule = 'III'
  assert.deepEqual(await refreshFederal(last, backup(bulk(xml, last.asOf)), agree), retainFederal(last))
})
test('Malformed federal metadata and incomplete current data are rejected by the website', async () => {
  const raw = await bundled()
  raw.federal = await refreshFederal(undefined, backup(), agree)
  assert.equal(parseUpdates(raw).federal.source, 'govinfo')
  for (const field of [
    { volumeAmended: undefined },
    { source: 'other' },
    { deaCompared: day(-2) },
    { asOf: day(-2) },
    { compounds: {} },
  ]) {
    assert.throws(() => parseUpdates({ ...raw, federal: { ...raw.federal, ...field } }))
  }
})
