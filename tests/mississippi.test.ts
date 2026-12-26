import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { mississippi } from '../scripts/updates/mississippi'
import { lawText } from '../scripts/updates/laws'
import statutes from '../data/statutes.json'

beforeEach((t) => {
  if ('mock' in t) t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-26T00:00:00Z') })
})

const fixtures = {
  MS1: [2026, 'SB', 2117, 325, '41-29-113', 'psilocybin'],
  MS3: [2023, 'HB', 4, 431, '41-29-117', 'ketamine'],
  MSP: [2026, 'SB', 2056, 322, '41-29-111', 'crystalline polymorph psilocybin'],
} as const

type Id = keyof typeof fixtures
type Change = (text: string, url: string) => string
const unchanged: Change = (text) => text

function read(id: Id, change: Change = unchanged) {
  const [year, chamber, number, chapter, section, anchor] = fixtures[id]
  const source = statutes.MS.find((s) => s.resolver === id)!
  const indexYears: number[] = []
  const fetch = async (url: string) => {
    if (url === source.url)
      return change(
        `${year} Regular Session ${chamber === 'SB' ? 'Senate' : 'House'} Bill ${number} (As Sent to Governor) ${section} ${anchor} from and after July 1, ${year}.`,
        url,
      )
    assert.equal(url, `https://billstatus.lbo.ms.gov/sessions/${year}/measures/${chamber}/${number}`)
    return change(
      `${year} Regular Session ${chamber} ${number} Law Approved by the Governor Current Code Sections ${section} A Disposition Law Effective Date July 1, ${year} Chapter ${chapter} Fiscal Note`,
      url,
    )
  }
  const raw = async (url: string) => {
    const session = Number(new URL(url).pathname.split('/')[2])
    assert.equal(
      url,
      `https://billstatus.lbo.ms.gov/sessions/${session}/measures?codeSection=${section}`,
    )
    indexYears.push(session)
    const header = `<div class="measure-print-context">${session} Regular Session Code Section: ${section} &#xB7; Measure List: All Measures · Text Versions: current · Order: number Page 1 · Indexed 2026-11-04 19:39:53Z</div>`
    if (session === 2025) return change(`${header}<h2>No Matching Measures</h2></html>`, url)
    const row = (measure: string, status: string) =>
      `<tr><td><a class="measure-title" href="/sessions/${session}/measures/${measure}">Bill</a></td><td><span class="status-badge status-${status}</span></td></tr>`
    const first = session === year ? row(`${chamber}/${number}`, 'approved">Law') : ''
    return change(
      `${header}<table id="measureGrid"><tbody>${first}${row('HB/801', 'dead">Dead')}</tbody></table><nav class="pagination-bar"><span class="current-page">1</span></nav></html>`,
      url,
    )
  }
  return { result: mississippi(id, fetch, raw, lawText), indexYears, source }
}

test('Three Mississippi acts require an approval, correct chapter, effective date and section history', async () => {
  for (const id of Object.keys(fixtures) as Id[]) {
    const { result, indexYears, source } = read(id)
    const record = await result
    assert.equal(record.partial, false)
    assert.equal(record.url, source.url)
    assert.equal(record.title, source.title)
    assert.match(record.note, /Special sessions/)
    if (id === 'MSP') assert.match(record.note, /Neither condition was checked/)
    assert.deepEqual(indexYears, id === 'MS3' ? [2023, 2024, 2025, 2026] : [2026])
  }
})

test('Mississippi flags competing measures, an incomplete index or inconsistent dates', async () => {
  for (const [before, after] of [
    ['dead">Dead', 'approved">Law'],
    ['dead">Dead', 'pending">Pending'],
    ['</nav>', '<a>2</a></nav>'],
    ['</tbody>', ''],
    ['Approved by the Governor Current', 'As Introduced'],
    ['Chapter 325', 'Chapter 999'],
    ['2026-11-04', '2026-02-31'],
    ['2026-11-04', '2028-01-01'],
    ['from and after July', 'from and after May'],
    ['Code Section: 41-29-113', 'Code Section: 41-29-111'],
    ['/SB/2117', '/HB/2117'],
  ])
    assert.equal((await read('MS1', (s) => s.replace(before, after)).result).partial, true, before)
})

test('Mississippi checks later regular sessions and retains the original act if a status lookup fails', async () => {
  for (const match of ['/2024/measures?', '/2025/measures?', '/HB/4']) {
    const record = await read('MS3', (s, url) => {
      if (url.includes(match)) throw Error('offline')
      return s
    }).result
    assert.equal(record.partial, true)
    assert.match(record.body, /ketamine/)
  }
  const change = await read('MS3', (s, url) =>
    url.includes('/2026/') ? s.replace('dead">Dead', 'approved">Law') : s,
  ).result
  assert.equal(change.partial, true)
})

test('Mississippi rejects unexpected text and unregistered inputs without following supplied URLs', async () => {
  await assert.rejects(
    read('MSP', (s) => s.replace('Senate Bill 2056', 'House Bill 2056')).result,
    /Unexpected/,
  )
  const deny = async () => assert.fail('unexpected request')
  await assert.rejects(mississippi('https://example.org/', deny, deny, lawText), /Unregistered/)
})
