import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compareDea, deaListUrl } from '../scripts/updates/dea-list'

const now = Date.parse('2026-12-26')
const entries = [
  'Ibogaine 7260 I N',
  'Ketamine 7285 III N Ketalar',
  'Lysergic acid diethylamide 7315 I N LSD',
  'Mescaline 7381 I N',
  '3,4-Methylenedioxymethamphetamine 7405 I N MDMA',
  '5-Methoxy-N,N-dimethyltryptamine 7431 I N 5-MeO-DMT',
  'Dimethyltryptamine 7435 I N DMT',
  'Psilocybin 7437 I N',
]
const parents = Object.fromEntries(
  entries.map((line) => {
    const [, term, code, schedule] = /^(.+?) (\d+) (\w+) N/.exec(line)!
    return [code, { term: term.toLowerCase(), code, schedule }]
  }),
)
const compounds = { ...parents, ayahuasca: parents['7435'], esketamine: parents['7285'] }
const pages = Array.from({ length: 23 }, (_, i) =>
  [
    '     CSA',
    'SUBSTANCE    CSCN   SCH NARC  OTHER NAMES',
    ...Array.from({ length: 24 }, (_, j) => 'Example ' + (2000 + i * 24 + j) + ' IV N'),
    ...(i === 12 ? entries : []),
    'Controlled Substances - by Controlled Substance Code Number',
    '15-Dec-26                Page ' + (i + 1) + ' of 23',
  ].join('\n'),
)
const list = pages.join('\n\f') + '\n\f'

test('DEA corroborates all eight distinct parent codes and reports the printed date', () => {
  assert.equal(new URL(deaListUrl).hostname, 'www.deadiversion.usdoj.gov')
  assert.deepEqual(compareDea(list, compounds, now), { date: '2026-12-15', agrees: true })
  assert.deepEqual(compareDea(list.replace('7285 III', '7285 II'), compounds, now), {
    date: '2026-12-15',
    agrees: false,
  })
})

test('DEA rejects contradictions between aliases or missing parents in the supplied CFR rows', () => {
  assert.throws(
    () =>
      compareDea(list, { ...compounds, esketamine: { ...compounds.esketamine, schedule: 'I' } }, now),
    /conflicting/,
  )
  assert.throws(
    () =>
      compareDea(list, { ...compounds, ayahuasca: { ...compounds.ayahuasca, term: 'Ayahuasca' } }, now),
    /conflicting/,
  )
  const partial = { ...parents }
  delete partial['7315']
  assert.throws(() => compareDea(list, partial, now), /Incomplete/)
})

test('DEA requires each exact parent name, code and valid schedule once, even after an apparent disagreement', () => {
  for (const altered of [
    list.replace('Ketamine', 'Deschloroketamine'),
    list.replace('Ibogaine', 'Ibogaine derivative'),
    list.replace('7437', '7436'),
    list.replace('7381 I', '7381 VI'),
    list.replace(entries[1], entries[1] + '\n' + entries[1]),
    list.replace(entries[1], entries[1] + '\nKetamine 7285 II N'),
    list.replace('7285 III', '7285 II').replace(entries[6], ''),
  ])
    assert.throws(() => compareDea(altered, compounds, now))
})

test('DEA rejects incomplete pages, inconsistent dates, impossible dates and old editions', () => {
  for (const altered of [
    pages.slice(0, -1).join('\f'),
    list.replace('Page 2 of', 'Page 1 of'),
    list.replace('Page 5 of 23', 'Page 5 of 22'),
    list.replace('SUBSTANCE', ''),
    list.replace('15-Dec-26', '14-Dec-26'),
    list.replaceAll('15-Dec-26', '31-Feb-26'),
    list.replaceAll('15-Dec-26', '27-Dec-26'),
    list.replaceAll('15-Dec-26', '01-Jan-26'),
  ])
    assert.throws(() => compareDea(altered, compounds, now))
})
