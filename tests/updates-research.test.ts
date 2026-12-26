import { test } from 'node:test'
import assert from 'node:assert/strict'
import compounds from '../data/compounds.json'
import {
  literatureQuery,
  matchesCompound,
  noticesFor,
  readRecords,
  refreshResearch,
  selectPublications,
} from '../scripts/updates/research-feed'

const day = '2026-12-25'
const record = {
  pmid: '1234',
  source: 'MED' as const,
  title: 'Clinical research on psilocybin.',
  doi: '10.1234/abc',
  abstractText: 'Do not publish the abstract.',
  firstPublicationDate: day,
  firstIndexDate: day,
  pubTypeList: { pubType: ['Journal Article', 'Randomized Controlled Trial'] },
  journalInfo: { journal: { title: 'Example Journal' } },
}
const corrected = {
  ...record,
  commentCorrectionList: { commentCorrection: [{ type: 'Erratum in', id: '56789', source: 'MED' }] },
}
test('research feed disambiguates drug names and acronyms in PubMed title matches', () => {
  for (const compound of compounds) {
    const query = literatureQuery(compound.slug, day)
    assert.match(query, /SRC:MED AND \(TITLE:/)
    assert.match(query, /2026-12-25\] sort_date:y$/)
    assert.ok(matchesCompound(compound.slug, compound.name, 'psychedelic'))
  }
  assert.ok(!matchesCompound('dmt', '5-MeO-DMT is a psychedelic'))
  assert.ok(!matchesCompound('dmt', '5‑methoxy‑N,N‑dimethyltryptamine'))
  assert.ok(!matchesCompound('dmt', '4-AcO-DMT is a psychedelic'))
  assert.ok(!matchesCompound('dmt', 'DMT for multiple sclerosis'))
  assert.ok(!matchesCompound('lsd', 'LSD in biochemical analysis'))
  assert.ok(!matchesCompound('lsd', 'LSD1 active protein'))
  assert.ok(matchesCompound('dmt', 'N,N-dimethyltryptamine and 5-MeO-DMT'))
  assert.ok(matchesCompound('5-meo-dmt', 'Psychedelic mebufotenin'))
  assert.ok(matchesCompound('esketamine', 'S-ketamine'))
  assert.ok(!matchesCompound('ketamine', 'S-ketamine and esketamine'))
})
test('a recent list excludes misleading records, strips markup and deduplicates', () => {
  const items = selectPublications(
    [
      { ...record, pmid: '200', firstPublicationDate: '2026-12-23' },
      { ...record, title: 'Psilocybin and 5-HT&lt;sub&gt;2A&lt;/sub&gt;.' },
      { ...record, pmid: '900', doi: '10.5678/z', firstPublicationDate: '2026-12-26' },
      { ...record, pmid: '901', doi: '10.1234/w', title: 'How to prepare psilocybin' },
      { ...record, pmid: '902', doi: '10.1234/y', title: 'Psilocybin &lt;script&gt;' },
      { ...record, pmid: '904', doi: '10.1234/p', title: 'Psilocybin biosynthesis study' },
      { ...record, pmid: '903', doi: '10.1234/x', title: 'Psilocybin 20 mg and therapy.' },
    ],
    'psilocybin',
    day,
  )
  assert.deepEqual(items, [
    {
      id: '1234',
      title: 'Psilocybin and 5-HT2A.',
      url: 'https://pubmed.ncbi.nlm.nih.gov/1234/',
      date: day,
      firstIndexed: day,
      journal: 'Example Journal',
      kind: 'Randomized Controlled Trial',
      doi: '10.1234/abc',
    },
  ])
  assert.throws(() => readRecords({ hitCount: 2, resultList: { result: [record] } }, 50), /Incomplete/)
  assert.throws(() =>
    readRecords({ hitCount: 1, resultList: { result: [{ ...record, pmid: '1/2' }] } }, 50),
  )
})
test('PubMed updates, retractions, corrections and expressions of concern are flagged before publication', () => {
  assert.deepEqual(noticesFor(corrected), [
    { id: '1234', type: 'Correction', url: 'https://pubmed.ncbi.nlm.nih.gov/56789/' },
  ])
  for (const type of ['Retraction in', 'Expression of concern in', 'Erratum in', 'Update in']) {
    const item = {
      ...record,
      commentCorrectionList: { commentCorrection: [{ type, id: '12345', source: 'MED' }] },
    }
    assert.equal(selectPublications([item], 'psilocybin', day).length, 0)
  }
  for (const flag of [
    'Retracted Publication',
    'Retraction of Publication',
    'Expression of Concern',
    'Published Erratum',
  ]) {
    assert.equal(
      selectPublications(
        [{ ...record, pubTypeList: { pubType: ['Journal Article', flag] } }],
        'psilocybin',
        day,
      ).length,
      0,
    )
  }
  assert.equal(
    noticesFor({ ...record, commentCorrectionList: { commentCorrection: [{ type: 'Comment in' }] } })
      .length,
    0,
  )
})
test('outages keep original successful dates, preserve correction warnings and never imply no evidence', async () => {
  const slugs = compounds.map((c) => c.slug)
  const previous = await refreshResearch(slugs, ['1234'], day + 'T11:00:00.000Z', async (q) =>
    q.includes('EXT_ID:') ? [corrected] : [record],
  )
  assert.equal(previous.compounds.psilocybin.status, 'ok')
  assert.equal(previous.compounds.lsd.status, 'unavailable')
  assert.equal(previous.audit.status, 'ok')
  const next = await refreshResearch(
    slugs,
    ['1234'],
    day + 'T12:00:00.000Z',
    async () => {
      throw Error('offline')
    },
    previous,
  )
  assert.equal(next.compounds.psilocybin.status, 'stale')
  assert.equal(next.compounds.psilocybin.checkedAt, previous.compounds.psilocybin.checkedAt)
  assert.deepEqual(next.compounds.psilocybin.items, previous.compounds.psilocybin.items)
  assert.equal(next.compounds.lsd.checkedAt, null)
  assert.equal(next.audit.status, 'stale')
  assert.deepEqual(next.audit.notices, previous.audit.notices)
  const partial = await refreshResearch(
    slugs,
    ['1234', '5678'],
    day + 'T13:00:00.000Z',
    async () => [{ ...record, pmid: '5678' }],
    previous,
  )
  assert.equal(partial.audit.status, 'partial')
  assert.equal(partial.audit.checked, 1)
  assert.equal(partial.audit.total, 2)
  assert.deepEqual(partial.audit.notices, previous.audit.notices)
})
