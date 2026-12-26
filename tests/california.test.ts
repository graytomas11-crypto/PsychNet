import { test } from 'node:test'
import assert from 'node:assert/strict'
import { california } from '../scripts/updates/california'

const board = 'https://www.pharmacy.ca.gov/laws_regs/lawbook.pdf'
const copies = 'https://california.public.law/codes/health_and_safety_code_section_'
const opening = '(a) The controlled substances listed in this section are included in Schedule '
const first =
  opening +
  'I. ' +
  'sample '.repeat(980) +
  '(18) Psilocybin. (19) Example--alpha-methylphenethylamine. (3) N-Ethylamphetamine, including its salts.'
const third =
  opening +
  'III. ' +
  'sample '.repeat(690) +
  '(g) Ketamine. (h) Example in a drug product approved by the federal Food and Drug Administration.'
const h1 = '11054. Schedule I Controlled Substances '
const h2 = '11055. Schedule II Controlled Substances '
const h3 = '11056. Schedule III Controlled Substances '
const h4 = '11057. Schedule IV Controlled Substances '
const pdf =
  '2026 LAWBOOK FOR PHARMACY ' +
  h1 +
  h2 +
  h3 +
  h4 +
  h1 +
  first +
  ' 655 Rev 07/2026 656 Rev 07/2026 ' +
  h2 +
  'Other section. ' +
  h3 +
  third +
  ' 676 Rev 07/2026 ' +
  h4 +
  'Other section.'
function copy(id: '11054' | '11056', date = 'Dec. 14, 2026') {
  const text = id === '11054' ? first.replace('--alpha-', '—alpha') : third
  return (
    'Health and Safety Code section ' +
    id +
    ' ' +
    text +
    ' Source: Section ' +
    id +
    ' (updated Jan. 1, 2026; accessed ' +
    date +
    ').'
  )
}

test('California sections resolve separately from the current Board book with dated comparisons', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 26) })
  for (const id of ['11054', '11056'] as const) {
    const result = await california(id, async (url) => {
      if (url === board) return pdf
      assert.equal(url, copies + id)
      return copy(id)
    })
    assert.equal(result.url, board + '#page=' + (id === '11054' ? '655' : '676'))
    assert.equal(result.edition, '202607')
    assert.equal(result.partial, false)
    assert.equal(result.body, id === '11054' ? first : third)
    assert.match(result.note, /matched.*2026-12-14/)
    assert.equal(result.related.url, copies + id)
  }
})

test('New lawbook revisions follow the publisher at the same address', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 8, 28) })
  const newer = pdf.replaceAll('2026', '2027').replaceAll('07/', '8/')
  const checked = await california('11056', async (url) =>
    url === board ? newer : copy('11056', 'September 27, 2027'),
  )
  assert.equal(checked.edition, '202708')
  assert.equal(checked.partial, false)
  assert.match(checked.note, /2027-09-27/)
})

test('An older, missing, invalid or materially different comparison never replaces official text', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 26) })
  for (const alternate of [
    undefined,
    copy('11054', 'Dec. 31, 2030'),
    copy('11054', 'Feb. 31, 2026'),
    copy('11054', 'June 1, 2026'),
    copy('11056'),
    copy('11054').replace('Psilocybin', 'Ketamine'),
    copy('11054').replace('(18)', '(28)'),
  ]) {
    const result = await california('11054', async (url) => {
      if (url === board) return pdf
      if (!alternate) throw Error('Offline')
      return alternate
    })
    assert.equal(result.body, first)
    assert.equal(result.partial, true)
  }
})

test('Reject missing, incomplete, mixed and invalid Board editions before any cross-check', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 26) })
  for (const broken of [
    'Challenge',
    pdf.replace(first, 'Psilocybin.'),
    pdf.replaceAll(h2, ''),
    pdf.replace('N-Ethylamphetamine', 'Different'),
    pdf.replace('656 Rev', '657 Rev'),
    pdf.replace('655 Rev 07/2026', '655 Rev 10/2026'),
    pdf.replaceAll('07/', '13/'),
    pdf.replaceAll('2026', '2028'),
    pdf.replace(first, first + h4 + first),
  ]) {
    await assert.rejects(
      california('11054', async () => broken),
      /California/,
    )
  }
  await assert.rejects(
    california('11056', async () => {
      throw Error('Offline')
    }),
    /Offline/,
  )
})
