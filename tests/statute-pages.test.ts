import { test } from 'node:test'
import assert from 'node:assert/strict'
import registry from '../data/statutes.json'
import { checkSource } from '../scripts/updates/laws'
import { kansas, texas } from '../scripts/updates/statute-pages'

const offline = async (): Promise<string> => {
  throw Error('offline')
}
function section(i: number) {
  const n = i ? 9 : 5
  const schedule = i ? 'III' : 'I'
  return [
    '2026 Kansas Statutes',
    'Navigation mention of ibogaine.',
    '65-410' +
      n +
      '. Substances included in schedule ' +
      schedule +
      '. (a) The controlled substances listed in this section are included in schedule ' +
      schedule +
      ' and',
    i ? 'ketamine' : 'psilocybin',
    'section text. '.repeat(i ? 820 : 1600),
    i ? 'depressant effect on the central nervous system.' : 'N-propionyl group by another acyl group.',
    'History: L. 1972, ch. 234, § ' + n + ';',
    i ? 'L. 2026, ch. 133, § 3;' : 'L. 2026, ch. 157, § 3;',
    "July 1. Revisor's Note unrelated cross reference to mescaline.",
  ].join(' ')
}

test('Kansas law links resolve only to the registered section in the legislature, PDF or Revisor', async () => {
  for (const [index, source] of registry.KS.entries()) {
    const digit = index ? 9 : 5
    const label = '065_041_000' + digit
    const fragment = '065_000_0000_chapter/065_041_0000_article/' + label + '_section/' + label + '_k'
    const addresses = [
      'https://www.kslegislature.gov/laws/' + fragment + '/',
      'https://www.kslegislature.gov/media/statute/' + fragment + '.pdf',
      source.url,
    ]
    for (const [attempt, url] of addresses.entries()) {
      const calls: string[] = []
      const record = await checkSource(source, undefined, async (address) => {
        calls.push(address)
        if (address !== url) throw Error('timeout')
        return section(index)
      })
      assert.equal(record.status, 'ok')
      assert.equal(record.url, url)
      assert.equal(record.edition, '2026')
      assert.equal(record.related?.url, attempt === 2 ? addresses[0] : source.url)
      assert.deepEqual(calls, addresses.slice(0, attempt + 1))
      assert.deepEqual(record.matches, [index ? 'ketamine' : 'psilocybin'])
      assert.match(record.note!, /differ in some wording/)
      const missing = await checkSource(source, record, offline)
      assert.equal(missing.status, 'stale')
      assert.equal(missing.checkedAt, record.checkedAt)
      assert.equal(missing.digest, record.digest)
    }
  }
})

test('Kansas rejects another schedule, incomplete text, missing or older history, invalid book dates and duplicate sections', async () => {
  for (const [i, source] of registry.KS.entries()) {
    const text = section(i)
    const id = i ? 'KS3' : 'KS1'
    for (const wrong of [
      section(1 - i),
      text.slice(0, 200),
      text + text,
      text.replace('History:', 'Commentary:'),
      text.replace('2026, ch.', '2023, ch.'),
      text.replace("Revisor's Note", ''),
      text.replace('July 1.', ''),
      text.replace('L. 1972', 'L. 1980'),
      text.replace(/psilocybin|ketamine/, 'missing'),
    ]) {
      await assert.rejects(kansas(id, source, async () => wrong))
    }
    for (const year of ['2025', '2999']) {
      await assert.rejects(
        kansas(id, source, async (url) =>
          url === source.url ? offline() : text.replace('2026 Kansas', year + ' Kansas'),
        ),
      )
    }
    const valid = await checkSource(source, undefined, async () => text)
    const old = await checkSource(source, { ...valid, edition: '2027' }, async () => text)
    assert.equal(old.status, 'stale')
    assert.equal(old.edition, '2027')
    assert.equal(old.checkedAt, valid.checkedAt)
  }
})

function chapter() {
  const headings = Array.from(
    { length: 125 },
    (_, i) => 'Sec. 481.' + String(i + 1).padStart(3, '0') + '. text.',
  ).join(' ')
  return [
    'HEALTH AND SAFETY CODE TITLE 6.',
    'CHAPTER 481. TEXAS CONTROLLED SUBSTANCES ACT',
    headings,
    'psilocybin and ketamine',
    'example text. '.repeat(19000),
    'Acts 2025, 89th Leg.',
    'Sec. 481.354. REPORT.',
    'Acts 2013, 83rd Leg., R.S., Ch. 1226 (S.B. 1643 ), Sec. 4, eff. September 1, 2013.',
  ].join(' ')
}
test('Texas accepts equivalent complete chapter pages and retains the last reading after a double failure', async () => {
  const source = registry.TX[0]
  const text = chapter()
  const primary = await checkSource(source, undefined, async () => text)
  assert.equal(primary.status, 'ok')
  const copy = await checkSource(source, primary, async (url) =>
    url === source.url ? 'Texas Constitution and Statutes' : text,
  )
  assert.equal(copy.status, 'ok')
  assert.equal(copy.url, 'https://tcss.legis.texas.gov/resources/HS/htm/HS.481.htm')
  assert.equal(copy.related?.url, source.url)
  assert.deepEqual(copy.matches, ['psilocybin', 'ketamine'])
  assert.equal(copy.digest, primary.digest)
  assert.equal(copy.edition, '2025')
  assert.equal(copy.changedAt, primary.changedAt)
  const down = await checkSource(source, copy, offline)
  assert.equal(down.status, 'stale')
  assert.equal(down.url, copy.url)
  assert.equal(down.checkedAt, copy.checkedAt)
})

test('Texas rejects shells, truncated or wrong chapters, gaps and obsolete amendments', async () => {
  const source = registry.TX[0]
  const text = chapter()
  for (const wrong of [
    'Texas Constitution and Statutes',
    text.slice(0, -135),
    text.replace('CHAPTER 481', 'CHAPTER 482'),
    text.replace('481.103.', '481.101.'),
    text.replace('Acts 2025', 'Acts 2024'),
    text.replace('2013, 83rd', '2999, 83rd'),
    text.replace('ketamine', 'missing'),
    text.replace('psilocybin', 'missing'),
  ]) {
    await assert.rejects(texas(source, async () => wrong))
  }
})

test('State source registrations cannot redirect the readers to another URL or statute', async () => {
  let count = 0
  const read = async () => {
    count++
    return ''
  }
  await assert.rejects(kansas('KS1', registry.KS[1], read))
  await assert.rejects(kansas('KS3', { ...registry.KS[1], url: 'https://example.org/' }, read))
  await assert.rejects(texas({ ...registry.TX[0], title: 'Chapter 480' }, read))
  await assert.rejects(texas({ ...registry.TX[0], url: 'https://example.org/' }, read))
  assert.equal(count, 0)
})
