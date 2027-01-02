import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import statutes from '../data/statutes.json'
import { mississippi } from '../scripts/updates/mississippi'
import { checkSource, lawText, summarize } from '../scripts/updates/laws'
import { recover } from '../scripts/updates/retry-laws'

beforeEach((t) => {
  if ('mock' in t) t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 2) })
})

const ls = 'https://billstatus.ls.state.ms.us'
const law = statutes.MS.find((s) => s.resolver === 'MS1')!
const title = '2026 Regular Session Senate Bill 2117 (As Sent to Governor) 41-29-113 psilocybin '
const section = title + 'sample '.repeat(65) + 'from and after July 1, 2026.'
const history = ls + '/2026/pdf/history/SB/SB2117.xml'
const other = ls + '/2026/pdf/history/HB/HB0865.xml'
const index = ls + '/2026/pdf/code_sections/041/00290113.xml'
const directory = ls + '/sessions.htm'
const approved = '03/13 Approved by Governor'
const tabled = '02/10 (H) Tabled'
const form = ls + '/2027/pdf/lookup.htm'
const query = ls + '/perl/2027p_cs.pl?title=41&chapter=29&section=113&sub='
const documentPath = '../../../..' + new URL(law.url).pathname
const empty =
  '<html><head><title>Document not found.</title></head><body>Code Section 041-0029-0113 is not found. This code section does not have any measures effecting it during this session.</body></html>'

function disposition(chamber: string, number: number, dead = false) {
  return `<HISTORY><YEAR>2026</YEAR><SESSION>Regular Session</SESSION>
  <MEASURE><MSR_HS>${chamber[0]}</MSR_HS><MSR_TYPE>B</MSR_TYPE><MSR_NUM>  ${number}</MSR_NUM><SHORT_MSRID>${chamber} ${number}</SHORT_MSRID></MEASURE>
  <BACKGROUND><DISPOSITION>${dead ? 'Dead' : 'Law'}</DISPOSITION><EFFECTIVEDATE>July 1, 2026</EFFECTIVEDATE>${dead ? '' : '<CHAPNUM> 325</CHAPNUM>'}</BACKGROUND>
  <CODESECTIONS><AFFECT>A</AFFECT><SECTION>041-0029-0113</SECTION><SECTIONLINK>../../code_sections/041/00290113.xml</SECTIONLINK></CODESECTIONS>
  <ACTION><ACT_DESC>Introduced</ACT_DESC></ACTION><ACTION><ACT_DESC>${dead ? tabled : approved}</ACT_DESC></ACTION>
  <DOCUMENTS><CURRENT><CURRENT_OTHER>${documentPath}</CURRENT_OTHER></CURRENT><ASG><ASG_OTHER>${documentPath}</ASG_OTHER></ASG></DOCUMENTS></HISTORY>`
}

function row(chamber: string, number: number, action: string) {
  const id = chamber + String(number).padStart(4, '0')
  const file = chamber === 'SB' ? '2100-2199/' + id + 'SG' : '0800-0899/' + id + 'CS'
  return `<MSRGROUP><MEASURE>${chamber} ${number}</MEASURE><MEASURELINK>../../../../documents/2026/pdf/${chamber}/${file}.pdf</MEASURELINK>
  <ACTION>${action}</ACTION><ACTIONLINK>../../history/${chamber}/${id}.xml</ACTIONLINK></MSRGROUP>`
}

function fixtures() {
  const pages: Record<string, string> = {
    [law.url]: section,
    [history]: disposition('SB', 2117),
    [other]: disposition('HB', 865, true),
    [index]: `<?xml version="1.0" encoding="ISO-8859-1"?>
    <?xml-stylesheet type="text/xsl" href="../../dtds_xslts/lastaction.xslt"?>
    <!DOCTYPE LASTACTION SYSTEM "../../dtds_xslts/lastaction.dtd">
    <LASTACTION><FORMATSESSION>2026 Regular Session</FORMATSESSION>
    <TITLELINE>Code Section 041-0029-0113</TITLELINE><ITEMDESC>041-0029-0113</ITEMDESC>
    <MAINMENULINK>../../mainmenu.htm</MAINMENULINK><DATETIMELASTCHG>06/22/2026 at 10:54</DATETIMELASTCHG>
    ${row('SB', 2117, approved)}${row('HB', 865, tabled)}${row('HB', 864, '02/03 (H) Died In Committee')}</LASTACTION>`,
    [directory]:
      '<html><table>Current Year <A HREF="/2026/pdf/mainmenu.htm">2026 Regular Session</a></table>Previous Sessions <A HREF="/2025/pdf/mainmenu.htm">2025 Regular Session</a></html>',
  }
  const calls: string[] = []
  const read = async (url: string) => {
    calls.push(url)
    if (pages[url] === undefined) throw Error(url.includes('.lbo.') ? 'HTTP 403' : 'HTTP 404')
    return pages[url]
  }
  return { pages, calls, read, run: () => mississippi('MS1', read, read, lawText) }
}

test('A blocked LBO recovers through matching history and all archive rows, including the tabled bill disposition', async () => {
  const { run, calls } = fixtures()
  const result = await run()
  assert.equal(result.partial, false)
  assert.equal(result.retryable, undefined)
  assert.equal(result.related.url, history)
  assert.deepEqual(
    result.citations?.slice(0, 3).map((c) => c.url),
    [index, other, directory],
  )
  assert.ok(calls.some((url) => url.startsWith('https://billstatus.lbo.ms.gov/')))
  assert.match(
    result.note,
    /2026 regular session only.*2027 regular session is not yet listed.*Prefilings/,
  )
})

test('Archive conflicts, missing rows, external references and unconfirmed dispositions remain retryable', async () => {
  for (const [url, before, after] of [
    [history, '<DISPOSITION>Law', '<DISPOSITION>Dead'],
    [history, ' 325', ' 329'],
    [history, 'July 1', 'July 2'],
    [history, 'SB 2117', 'HB 2117'],
    [history, 'SB2117SG.htm', 'SB2117IN.htm'],
    [history, '041-0029-0113', '041-0029-0117'],
    [history, approved, '02/14 Referred'],
    [other, '>Dead<', '>Pending<'],
    [other, tabled, '03/02 Reconsidered'],
    [index, '2026 Regular', '2025 Regular'],
    [index, '06/22/2026', '06/31/2026'],
    [index, '06/22/2026', '06/22/2027'],
    [index, 'Died In Committee', 'Passed'],
    [index, '02/03 (H) Died In Committee', approved],
    [index, row('SB', 2117, approved), ''],
    [index, '</LASTACTION>', row('SB', 2117, approved) + '</LASTACTION>'],
    [index, '../../history/HB/HB0865.xml', 'https://untrusted.test/bill'],
    [index, 'lastaction.dtd', 'other.dtd'],
    [index, '</LASTACTION>', ''],
    [index, '<ITEMDESC>', '<!ENTITY unexpected SYSTEM "https://untrusted.test/"><ITEMDESC>'],
    [directory, '2026 Regular Session', '2027 Regular Session'],
    [directory, '</html>', ''],
  ]) {
    const { pages, run, calls } = fixtures()
    assert.ok(pages[url].includes(before), before)
    pages[url] = pages[url].replace(before, after)
    const result = await run()
    assert.equal(result.partial, true, before)
    assert.equal(result.retryable, true, before)
    assert.equal(result.body, section)
    assert.ok(calls.every((u) => [ls, 'https://billstatus.lbo.ms.gov'].includes(new URL(u).origin)))
  }
})

test('An inconsistent primary record never falls through to a more favorable archive result', async () => {
  const { pages, run, calls } = fixtures()
  pages['https://billstatus.lbo.ms.gov/sessions/2026/measures/SB/2117'] =
    '2026 Regular Session SB 2117 Pending'
  pages['https://billstatus.lbo.ms.gov/sessions/2026/measures?codeSection=41-29-113'] =
    '<html>Incomplete</html>'
  const result = await run()
  assert.equal(result.partial, true)
  assert.equal(result.retryable, true)
  assert.ok(!calls.includes(history) && !calls.includes(index))
})

test('From opening day, only a matching lookup and explicit no-measures response support an empty year', async (t) => {
  t.mock.timers.setTime(Date.UTC(2027, 0, 5))
  const { pages, calls, run } = fixtures()
  assert.equal((await run()).partial, true)
  assert.ok(!calls.includes(directory))
  pages[form] =
    `<html><TITLE>2027 Regular Session - Lookup</TITLE><FORM ACTION="${ls}/perl/2027p_cs.pl" METHOD=GET></FORM></html>`
  for (const response of [
    '404',
    '<html>Unavailable</html>',
    empty.replace('0113', '0111'),
    empty.replace('</html>', ''),
  ]) {
    pages[query] = response
    assert.equal((await run()).partial, true)
  }
  pages[query] = empty
  const record = await run()
  assert.equal(record.partial, false)
  assert.match(record.note, /2026–2027 regular sessions/)
  assert.ok(record.citations?.some((c) => c.url === query))
  pages[form] = pages[form].replaceAll('2027', '2026')
  assert.equal((await run()).partial, true)
})

test('Mississippi partial checks enter the normal retry queue and preserve neighboring successes', async (t) => {
  const { read, pages } = fixtures()
  delete pages[other]
  const prior = await checkSource(law, undefined, read, read)
  assert.equal(prior.status, 'partial')
  assert.equal(prior.retryable, true)
  const rest = statutes.MS.slice(1).map((source) => ({
    ...source,
    status: 'ok' as const,
    matches: [],
    checkedAt: prior.checkedAt,
  }))
  const feed = { checkedAt: new Date().toISOString(), states: { MS: summarize([prior, ...rest]) } }
  t.mock.timers.tick(1000)
  pages[other] = disposition('HB', 865, true)
  const tried: string[] = []
  const count = await recover(feed, (source, old) => {
    tried.push(source.resolver!)
    return checkSource(source, old?.[0], read, read)
  })
  assert.equal(count, 1)
  assert.deepEqual(tried, ['MS1'])
  assert.equal(feed.states.MS.status, 'ok')
  assert.deepEqual(feed.states.MS.sources.slice(1), rest)
})
