import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import states from '../data/states.json'
import compounds from '../data/compounds.json'
import {
  billStatus,
  readBulk,
  endedSession,
  fields,
  matchCompounds,
  pickText,
  retainLaws,
  textMatches,
  unavailable,
} from '../scripts/updates/bills'

test('Bill CSV respects commas, doubled quotation marks, line breaks and blank cells', () => {
  assert.deepEqual(fields('IL,"A, B","a""b","c\nd",'), ['IL', 'A, B', 'a"b', 'c\nd', ''])
  assert.equal(fields('IL,"unfinished'), null)
})

test('The bill matcher searches all ten compounds and separates related names', () => {
  const full =
    'psilocyn midomafetamine lysergide ketamine ibogaine DMT peyote ayahuasca 5‑MeO‑DMT Spravato'
  assert.deepEqual(matchCompounds(full).sort(), compounds.map((c) => c.slug).sort())
  assert.deepEqual(matchCompounds('5-methoxy-N,N-dimethyltryptamine and 5 MeO DMT'), ['5-meo-dmt'])
  assert.deepEqual(matchCompounds('N, N-dimethyltryptamine'), ['dmt'])
  assert.deepEqual(matchCompounds('4-PO-DMT 4-hydroxy-N,N-dimethyltryptamine'), [])
  assert.deepEqual(matchCompounds('esketamine'), ['esketamine'])
  assert.deepEqual(matchCompounds('hallucinogens and psychedelics'), [])
})

test('Only matching Govbot bill text contributes text-only terms', () => {
  const row = { id: 'HB 42', session: '2026', code: 'AL' }
  const bill = { bill: 'al~2026~HB42', status: 'have', source: 'state_text', text: 'psilocybin' }
  const parts = [
    bill,
    { ...bill, text: 'MDMA', source: 'pdf_text' },
    { ...bill, text: 'ketamine', bill: 'al~2025~HB42' },
    { ...bill, text: 'LSD', source: 'sponsor_statement' },
    { ...bill, text: 'mescaline', status: 'tried_failed' },
  ]
  assert.deepEqual(textMatches(parts.map((p) => JSON.stringify(p)).join('\n'), row), [
    'psilocybin',
    'mdma',
  ])
})

test('A vote or proposed effective date does not establish enactment or eligibility', () => {
  const check = (s: string) => billStatus('2026-02-03', s, '2026-05-12', 'session')
  assert.equal(check('Referred to Committee on Health'), 'active')
  assert.equal(check('Passed House'), 'unknown')
  assert.equal(check('Effective date if signed by governor'), 'unknown')
  assert.equal(check('Signed by the Governor'), 'enacted')
  assert.equal(check('Approved P.L.2025, c.296.'), 'enacted')
  assert.equal(check('Governor signed'), 'enacted')
  assert.equal(check('Vetoed by Governor'), 'closed')
  assert.equal(check('Died in committee'), 'closed')
  assert.equal(check('Accompanied a study order, see H5281'), 'closed')
  assert.equal(check('Subcommittee meeting (Cancelled)'), 'unknown')
  assert.equal(billStatus('2025-02-03', 'Introduced', '2026-05-12', 'session'), 'unknown')
  assert.equal(billStatus('2026-08-01', 'Introduced', '2026-05-12', 'session'), 'unknown')
  assert.equal(billStatus('2026-02-03', 'Introduced', '2026-05-12', 'archive'), 'closed')
  assert.equal(billStatus('2026-02-03', 'Introduced', '2026-05-12', 'history'), 'unknown')
  assert.equal(endedSession('US', '119', '2027-01-03'), true)
  assert.equal(endedSession('NY', '2025-2026', '2027-01-01'), true)
  assert.equal(endedSession('CA', '20252026', '2026-06-17'), false)
})

test('Final text wins regardless of version order and unofficial links are ignored', () => {
  const v = (note: string, url: string) => ({ note, links: [{ url }] })
  const signed = v('Signed Act (06/04/2026)', 'https://leg.colorado.gov/final.pdf')
  const intro = v('Introduced', 'https://leg.colorado.gov/draft.pdf')
  const amendment = v('Committee Amendment', 'https://leg.colorado.gov/changes.pdf')
  const bogus = v('Chapter', 'https://leg.colorado.gov.example.org/changes.pdf')
  assert.equal(pickText([signed, intro, amendment, bogus], 'enacted'), signed.links[0].url)
  assert.equal(pickText([intro], 'enacted'), undefined)
  assert.equal(pickText([intro], 'active'), intro.links[0].url)
})

test('Retain enacted bills during session turnover, without reviving unpassed bills', () => {
  const law = {
    key: 'NY:2024:S1',
    id: 'S1',
    session: '2024',
    title: 'Pilot program',
    url: 'https://www.nysenate.gov/',
    compounds: ['psilocybin'],
    date: '2024-05-20',
    action: 'Signed by Governor',
    status: 'enacted' as const,
  }
  const proposal = {
    ...law,
    key: 'NY:2026:S1',
    session: '2026',
    status: 'active' as const,
    date: '2026-01-05',
    action: 'Referred',
  }
  assert.deepEqual(retainLaws([proposal], [law]), [proposal, law])
  assert.deepEqual(retainLaws([], [law, proposal]), [law])
  const previous = {
    checkedAt: '2026-02-01T00:00:00Z',
    sourceAt: '2026-02-01T00:00:00Z',
    status: 'ok' as const,
    items: [law],
    url: 'https://getgovbot.org/',
    scanned: 250,
    latestAction: proposal.date,
  }
  const failed = unavailable(previous)
  assert.equal(failed.checkedAt, previous.checkedAt)
  assert.deepEqual(failed.items, previous.items)
  assert.equal(failed.status, 'stale')
  assert.equal(unavailable().status, 'unavailable')
})

test('Bundled legislation covers every state, D.C. and Congress with source links', () => {
  const feed = JSON.parse(readFileSync('public/updates/bills.json', 'utf8'))
  for (const code of [...states.map((s) => s.code), 'US']) {
    const region = feed.states[code]
    assert.ok(region, code)
    if (region.status === 'ok') assert.ok(region.scanned > 0 && region.sourceAt && region.checkedAt)
    const ids = new Set()
    for (const item of region.items) {
      assert.ok(item.key.startsWith(code + ':') && !ids.has(item.key))
      ids.add(item.key)
      assert.match(item.url, /^https:\/\//)
      assert.ok(item.compounds.every((slug: string) => compounds.some((c) => c.slug === slug)))
    }
  }
})

test('transient bulk export failures back off, stay with the publisher and stop after three attempts', async () => {
  for (const key of ['manifest', 'archive', 'catalog'] as const) {
    const attempts: string[] = [],
      delays: number[] = []
    const result = await readBulk(
      key,
      async (url) => {
        attempts.push(url)
        if (attempts.length < 3) throw Error('Source unavailable 503')
        return Buffer.from('ready')
      },
      async (ms) => {
        delays.push(ms)
      },
    )
    assert.equal(result.toString(), 'ready')
    assert.equal(attempts[0], attempts[1])
    assert.deepEqual(delays, [2000, 7000])
    assert.equal(new URL(attempts[2]).hostname, key === 'catalog' ? 'api.github.com' : 'getgovbot.org')
  }
  let calls = 0
  await assert.rejects(
    readBulk(
      'manifest',
      async () => {
        calls++
        throw Error('offline')
      },
      async () => {},
    ),
    /three attempts/,
  )
  assert.equal(calls, 3)
})
