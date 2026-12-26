import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  checkEdition,
  documentDigest,
  checkSource,
  lawText,
  matchedTerms,
  summarize,
} from '../scripts/updates/laws'
import statutes from '../data/statutes.json'
import states from '../data/states.json'

test('Every state has at least one distinct law source with a text anchor', () => {
  assert.deepEqual(
    Object.keys(statutes).sort(),
    states
      .map((s) => s.code)
      .filter((c) => c !== 'DC')
      .sort(),
  )
  const urls = new Set<string>()
  for (const rows of Object.values(statutes)) {
    assert.ok(rows.length)
    for (const source of rows) {
      assert.equal(new URL(source.url).protocol, 'https:')
      assert.ok(source.title && source.anchor && source.kind)
      assert.ok(!urls.has(source.url))
      urls.add(source.url)
    }
  }
})

test('Names are direct text matches only, including aliases and punctuation variants', () => {
  assert.deepEqual(
    Object.keys(
      matchedTerms(
        'Psilocybin 3,4-methylenedioxy-N-methylamphetamine lysergic acid diethylamide Ketamine Ibogaine N,N–dimethyltryptamine Mescaline Ayahuasca 5-MeO-DMT Spravato',
      ),
    ),
    [
      'psilocybin',
      'mdma',
      'lsd',
      'ketamine',
      'ibogaine',
      'dmt',
      'mescaline',
      'ayahuasca',
      '5-meo-dmt',
      'esketamine',
    ],
  )
  assert.deepEqual(
    matchedTerms(
      '5-methoxy-N,N-dimethyltryptamine MDA methylenedioxyamphetamine esketamine lysergic acid',
    ),
    { '5-meo-dmt': '5-methoxy-N,N-dimethyltryptamine', esketamine: 'esketamine' },
  )
  assert.deepEqual(matchedTerms('3,4-methylenedioxymethamphetamine'), {
    mdma: '3,4-methylenedioxymethamphetamine',
  })
  assert.deepEqual(matchedTerms('DMT ketamine'), { dmt: 'DMT', ketamine: 'ketamine' })
  assert.deepEqual(matchedTerms('5-MeO-DMT Deschloroketamine'), { '5-meo-dmt': '5-MeO-DMT' })
})

test('Handle UTF-16 law text and ignore script-only matches', () => {
  const page = '<head>MDMA</head><script>DMT</script><p>lysergic&nbsp;acid&#32;diethylamide</p>'
  assert.deepEqual(matchedTerms(lawText(Buffer.from(page, 'utf16le'))), {
    lsd: 'lysergic acid diethylamide',
  })
})

test('Partial reads, page challenges, and network failures retain the last successful source', async () => {
  const source = {
    title: 'State code',
    url: 'https://example.org/law',
    anchor: 'schedules',
    kind: 'code',
  }
  const text = 'Schedules of substances. '.repeat(15)
  const first = await checkSource(source, undefined, async () => text + 'MDMA')
  assert.equal(first.status, 'ok')
  assert.equal(first.changedAt, undefined)
  const failed = await checkSource(source, first, async () => 'enable scripts '.repeat(30))
  assert.deepEqual(failed, { ...first, status: 'stale' })
  assert.equal(summarize([failed]).status, 'stale')
  const empty = await checkSource(source, undefined, async () => {
    throw Error('timeout')
  })
  assert.equal(summarize([empty]).status, 'unavailable')
  assert.equal(summarize([empty, first]).status, 'partial')
  const updated = await checkSource(source, failed, async () => text)
  assert.ok(updated.changedAt)
  assert.deepEqual(updated.matches, [])
  assert.ok(summarize([updated]).note)
  assert.equal((await checkSource(source, updated, async () => text)).changedAt, updated.changedAt)
  assert.equal(
    (await checkSource({ ...source, kind: 'guidance' }, undefined, async () => text)).status,
    'partial',
  )
})

test('Document comparison ignores common date banners and rendering counters', () => {
  const today =
    'Saturday, December 26, 2026 Facebook Twitter YouTube West Virginia Code Schedule I. Loading Articles 0.0028941 Bill History'
  const tomorrow =
    'Sunday, December 27, 2026 Facebook Twitter YouTube West Virginia Code Schedule I. Loading Articles 0.008934 Bill History'
  assert.equal(documentDigest(today), documentDigest(tomorrow))
  assert.notEqual(documentDigest(today), documentDigest(tomorrow.replace('Schedule I', 'Schedule III')))
})

test('Annual editions advance only when readable and never silently roll back', async () => {
  const source = {
    title: '2026 code',
    kind: 'edition',
    anchor: 'psiloc',
    url: 'https://example.org/2026/code',
    annual: 2026,
  }
  const content = 'Test text for statute. '.repeat(24) + 'Psilocybin'
  const prior = await checkEdition(source, [], async () => content, 2026)
  const current = await checkEdition(source, [prior], async () => content + ' LSD', 2027)
  assert.match(current.url, /2027/)
  assert.match(current.title, /2027/)
  assert.ok(current.changedAt)
  const interrupted = await checkEdition(
    source,
    [current],
    async (url) => (url.includes('2026') ? content : ''),
    2028,
  )
  assert.deepEqual(interrupted, { ...current, status: 'stale' })
  const late = await checkEdition(
    source,
    [prior],
    async (url) => (url.includes('2026') ? content : ''),
    2027,
  )
  assert.equal(late.url, prior.url)
})

const sectionFixture = {
  title: 'Test provision',
  url: 'https://www.ilga.gov/Documents/legislation/ilcs/documents/072005700K208.htm',
  kind: 'code',
  anchor: 'ketamine',
  section: {
    number: '208',
    schedule: 'III',
    copy: 'https://www.tocquevillelibrary.org/example',
    minimum: 110,
  },
}
const body =
  'Sec. 208. (a) The controlled substances listed in this Section are included in Schedule III. (b) Example Ketamine. (Source: P.A. 103-881, eff. 1-1-25.)'
const primary = '(720 ILCS 570/208) ' + body
const secondary =
  '720 ILCS 570/208 as saved 16 Oct 2026. ' + body.replace('25.)', '25 .)') + ' Previous: unrelated MDMA'

test('the section comparison requires both complete texts, ignores navigation and records the library date', async () => {
  const row = await checkSource(sectionFixture, undefined, async (url) =>
    url === sectionFixture.url ? primary : secondary,
  )
  assert.equal(row.verification?.result, 'match')
  assert.equal(row.verification?.asOf, '2026-10-16')
  assert.equal(row.url, sectionFixture.url)
  assert.deepEqual(row.matches, ['ketamine'])
  for (const malformed of [
    secondary.replace('570/208', '570/204'),
    secondary.replace('16 Oct 2026', 'unknown'),
    secondary.replace('(Source:', 'truncated'),
    secondary.replace('III.', 'I.'),
    'please enable JavaScript'.repeat(80),
  ]) {
    const single = await checkSource(sectionFixture, row, async (url) =>
      url === sectionFixture.url ? primary : malformed,
    )
    assert.equal(single.verification?.result, 'official-only')
    assert.equal(single.status, 'ok')
    assert.equal(single.changedAt, undefined)
  }
})

test('dated fallback is marked partial and cannot replace a newer official revision', async () => {
  const down = async (url: string) => {
    if (url === sectionFixture.url) throw Error('offline')
    return secondary
  }
  const initial = await checkEdition(sectionFixture, [], down)
  assert.equal(initial.verification?.result, 'copy-only')
  assert.equal(initial.status, 'partial')
  assert.equal(initial.url, sectionFixture.section.copy)
  const recovered = await checkEdition(sectionFixture, [initial], async (url) =>
    url === sectionFixture.url ? primary : secondary,
  )
  assert.equal(recovered.verification?.result, 'match')
  assert.equal(recovered.changedAt, undefined)
  const amended = await checkEdition(sectionFixture, [recovered], async (url) =>
    url === sectionFixture.url ? primary.replace('Example Ketamine', 'Amended text') : secondary,
  )
  assert.equal(amended.verification?.result, 'different')
  assert.equal(amended.url, sectionFixture.url)
  assert.ok(amended.changedAt)
  assert.deepEqual(amended.matches, [])
  const unchanged = await checkEdition(sectionFixture, [amended], down)
  assert.equal(unchanged.status, 'stale')
  assert.equal(unchanged.digest, amended.digest)
  assert.equal(unchanged.checkedAt, amended.checkedAt)
  const bothDown = await checkEdition(sectionFixture, [initial], async () => {
    throw Error('down')
  })
  assert.equal(bothDown.status, 'stale')
  assert.equal(bothDown.checkedAt, initial.checkedAt)
})

test('all four monitored backup copies have independent URLs and the expected state sections', () => {
  const pairs = [...statutes.AK, ...statutes.IL].filter((s) => 'section' in s)
  assert.equal(pairs.length, 4)
  for (const pair of pairs) {
    assert.ok(pair.section)
    const copy = new URL(pair.section.copy)
    assert.equal(copy.protocol, 'https:')
    assert.equal(copy.host, 'www.tocquevillelibrary.org')
    assert.ok(copy.pathname.endsWith('/section-' + pair.section.number))
    assert.notEqual(new URL(pair.url).host, copy.host)
  }
})

test('Alaska section matching checks the heading and final clause', async () => {
  const { readSection, illinoisPage } = await import('../scripts/updates/sections')
  const s = { number: '11.71.170', schedule: 'IVA', copy: 'https://example.org/', minimum: 60 }
  const text =
    '(a) A substance shall be placed in schedule IVA Example. (b) Ketamine, including tramadol.'
  const entry = readSection(s, 'Sec. 11.71.170. Schedule IVA. ' + text)
  assert.equal(
    readSection(s, 'AS 11.71.170 Schedule IVA as saved 15 Oct 2026. ' + text + ' Previous: other', true)
      .digest,
    entry.digest,
  )
  assert.throws(() => readSection(s, 'Sec. 11.71.150. Schedule IVA. ' + text))
  assert.throws(() => readSection(s, 'Sec. 11.71.170. Schedule IVA. ' + text.slice(0, -10)))
  await assert.rejects(illinoisPage('https://example.org/'), /Unknown Illinois source/)
  await assert.rejects(illinoisPage('https://www.ilga.gov/anything'), /Unknown Illinois source/)
})

test('a subsequent pass retries only missing documents and never changes an earlier success', async () => {
  const { recover } = await import('../scripts/updates/retry-laws')
  const day = '2026-01-01T00:00:00.000Z'
  const verified = { ...statutes.WI[0], status: 'ok' as const, checkedAt: day, matches: ['mdma'] }
  const unavailable = {
    ...statutes.WI[1],
    status: 'stale' as const,
    checkedAt: day,
    matches: ['ketamine'],
  }
  const items = { checkedAt: day, states: { WI: summarize([verified, unavailable]) } }
  const before = structuredClone(items)
  const attempted: string[] = []
  assert.equal(
    await recover(items, async (s, prior) => {
      attempted.push(s.url)
      assert.equal(prior?.[0].checkedAt, day)
      return { ...unavailable, checkedAt: null, status: 'unavailable' }
    }),
    0,
  )
  assert.deepEqual(attempted, [unavailable.url])
  assert.deepEqual(items, before)
  assert.equal(
    await recover(items, async (s) => {
      assert.equal(s.url, unavailable.url)
      return { ...unavailable, status: 'ok', checkedAt: '2026-01-02T10:00:00Z' }
    }),
    1,
  )
  assert.equal(items.states.WI.status, 'ok')
  assert.deepEqual(items.states.WI.sources[0], verified)
  assert.equal(
    await recover(items, async () => {
      throw Error('Unexpected recheck')
    }),
    0,
  )
  const invalid = structuredClone(before)
  invalid.states.WI.sources[1].url = 'https://example.org/unregistered'
  await assert.rejects(
    recover(invalid, async () => {
      throw Error('Unexpected download')
    }),
    /registration/,
  )
})
