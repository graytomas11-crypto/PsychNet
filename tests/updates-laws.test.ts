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
  const source = statutes.CO[0]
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
