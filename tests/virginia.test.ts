import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkSource, documentDigest } from '../scripts/updates/laws'
import registry from '../data/statutes.json'

function fixture(i: number) {
  const schedule = i ? 'III' : 'I'
  const term = i ? 'Ketamine' : 'Psilocybin'
  const number = i ? '54.1-3450' : '54.1-3446'
  const text =
    'The controlled substances listed in this section are included in Schedule ' +
    schedule +
    ': 1. ' +
    term +
    ' ' +
    'example wording. '.repeat(i ? 620 : 2300) +
    '1972, c. 798, § 54-524.84:' +
    (i ? 8 : 4) +
    '; history may exclude chapters whose provisions have expired.'
  return {
    html:
      'Code of Virginia Title 54.1. Professions and Occupations Chapter 34. Drug Control Act 12/27/2026 § ' +
      number +
      ' . Schedule ' +
      schedule +
      '. ' +
      text +
      ' Footer and contact details.',
    api: 'https://law.lis.virginia.gov/api/CoVSectionsGetSectionDetailsJson/' + number + '/',
    payload: {
      TitleNumber: '54.1',
      ChapterList: [
        {
          ChapterNum: '34',
          ChapterName: 'Drug Control Act',
          ArticleNum: '5',
          SectionNumber: number,
          SectionRange: '§ ' + number,
          SectionTitle: 'Schedule ' + schedule,
          Body: '<p>' + text + '</p>',
        },
      ],
    },
  }
}
async function down(): Promise<never> {
  throw Error('Offline')
}
test('Virginia checks both schedules from official HTML or section data without tracking the footer', async () => {
  for (const [i, s] of registry.VA.entries()) {
    const f = fixture(i)
    const primary = await checkSource(
      s,
      undefined,
      async (url) => {
        assert.equal(url, s.url)
        return f.html
      },
      down,
    )
    assert.equal(primary.status, 'ok')
    assert.deepEqual(primary.matches, [i ? 'ketamine' : 'psilocybin'])
    const again = await checkSource(s, primary, async () => f.html + ' Other navigation.', down)
    assert.equal(again.digest, primary.digest)
    const backup = await checkSource(s, primary, down, async (url) => {
      assert.equal(url, f.api)
      return JSON.stringify(f.payload)
    })
    assert.equal(backup.status, 'ok')
    assert.equal(backup.related?.url, f.api)
    assert.equal(backup.url, s.url)
    assert.equal(backup.digest, primary.digest)
    assert.equal(backup.changedAt, undefined)
    const changed = await checkSource(
      s,
      backup,
      async () => f.html.replace('example wording', 'revised wording'),
      down,
    )
    assert.equal(changed.status, 'ok')
    assert.notEqual(changed.digest, backup.digest)
    assert.equal(changed.changedAt, changed.checkedAt)
    const migrated = await checkSource(
      s,
      { ...primary, resolver: undefined, digest: documentDigest(f.html) },
      down,
      async () => JSON.stringify(f.payload),
    )
    assert.equal(migrated.changedAt, undefined)
    const outage = await checkSource(s, backup, down, down)
    assert.equal(outage.status, 'stale')
    assert.equal(outage.checkedAt, backup.checkedAt)
    assert.equal(outage.digest, primary.digest)
  }
})
test('A maintenance page, wrong article, schedule, title, missing history or truncated response cannot refresh Virginia', async () => {
  const s = registry.VA[0]
  const f = fixture(0)
  const row = f.payload.ChapterList[0]
  for (const bad of [
    { ...f.payload, TitleNumber: '55' },
    { ...f.payload, ChapterList: [row, row] },
    ...[
      { ChapterNum: '33' },
      { SectionTitle: 'Schedule III' },
      { SectionNumber: '54.1-3450' },
      { ArticleNum: '4' },
      { Body: row.Body.slice(0, -90) },
      { Body: row.Body.slice(-550) },
      { Body: row.Body.replace('Psilocybin', 'unrelated') },
      { Body: row.Body.replace('1972,', '1974,') },
      { Body: row.Body + row.Body },
    ].map((change) => ({ ...f.payload, ChapterList: [{ ...row, ...change }] })),
  ]) {
    const output = await checkSource(
      s,
      undefined,
      async () => '<h1>Maintenance</h1>',
      async () => JSON.stringify(bad),
    )
    assert.equal(output.status, 'unavailable')
    assert.equal(output.checkedAt, null)
  }
  const wrong = await checkSource(
    { ...s, url: 'https://example.org' },
    undefined,
    async () => f.html,
    async () => JSON.stringify(f.payload),
  )
  assert.equal(wrong.status, 'unavailable')
})
