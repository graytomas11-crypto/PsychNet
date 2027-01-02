import { createHash } from 'node:crypto'

type Read = (url: string) => Promise<string>
const legislature = 'https://www.legis.ga.gov/api/document/docs/default-source/'
const supplement = legislature + 'joint-features-document-library/t16-ch12-17-%28v14b%29-pdf.pdf'
export const georgiaIndex =
  legislature + 'general-statutes/sumdoc2026_finalb6de4f3e-b2e8-49d5-bc38-34c4f39c2207.pdf'
const governor = 'https://gov.georgia.gov'
const sessions = governor + '/executive-action/legislation/signed-legislation'
const regular = sessions + '/2026'
const special = regular + '-special-session'
// The governor's index identifies signed instruments. Fetch the identical
// as-passed PDFs from fixed General Assembly records, never from index links.
const documentBase = 'https://www.legis.ga.gov/api/legislation/document/'
const hb1329 = documentBase + '20252026/246942'
export const hb382 = documentBase + '20252026/248539'
const sb220 = documentBase + '20252026/247231'
const sb3ex = documentBase + '2026EX/249745'
const signed = ['hb-382', 'hb-1329', 'sb-220'].map(
  (bill) => '/document/2026-signed-legislation/' + bill + '/download',
)
const specialDocument = '/document/2026-special-session-signed-legislation/sb-3ex/download'

const citations = [
  { title: 'Legislative Counsel · 2026 Code index, PDF p. 64', url: georgiaIndex + '#page=64' },
  { title: 'Act 390 · HB 1329 § 1', url: hb1329 + '#page=1' },
  { title: 'Act 476 · HB 382 §§ 2, 3 and 8', url: hb382 + '#page=2' },
  { title: 'Act 712 · SB 220 § 3-9', url: sb220 + '#page=18' },
  { title: 'Governor · signed legislation by session', url: sessions },
  { title: '2026 regular session', url: regular },
  { title: '2026 special session', url: special },
  { title: 'Special session · SB 3EX', url: sb3ex },
]

function slice(text: string, start: string, stop: string, required: string[]) {
  const first = text.indexOf(start)
  const last = text.indexOf(stop, first + start.length)
  const result = text.slice(first, last)
  if (first < 0 || last < 0 || !required.every((term) => result.includes(term)))
    throw Error('Missing Georgia provision ' + start)
  return result
}

function fingerprint(values: string[]) {
  return createHash('sha256')
    .update([...values].sort().join('\n'))
    .digest('hex')
}

// Check the set of signed instruments, not volatile CMS page markup. Never
// treat a new link as a trusted download or assume its subject from its title.
function documents(html: string) {
  const paths = [...html.matchAll(/href="(\/document\/[^"]+)"/g)].map((row) => row[1])
  if (!paths.length) throw Error('Georgia signed legislation list unavailable')
  return paths
}

async function checkSessions(raw: Read) {
  const directory = await raw(sessions)
  const links = [...directory.matchAll(/href="([^"]*signed-legislation[^"]*)"/g)].map((m) =>
    m[1].replace(/^https:\/\/gov\.georgia\.gov/, ''),
  )
  const known = [regular.slice(governor.length), special.slice(governor.length)]
  if (!known.every((path) => links.includes(path))) throw Error('Georgia session directory incomplete')
  const recent = [
    ...new Set(
      links.filter((path) => /20\d{2}/.test(path) && Number(path.match(/20\d{2}/)?.[0]) >= 2026),
    ),
  ]
  const first = await raw(regular)
  const second = await raw(regular + '?page=1')
  const extra = await raw(special)
  const all = [...documents(first), ...documents(second)]
  const ex = documents(extra)
  if (
    !first.includes('page=1') ||
    !second.includes('page=0') ||
    new Set(all).size < 352 ||
    !signed.every((path) => all.includes(path)) ||
    !ex.includes(specialDocument)
  )
    throw Error('Incomplete Georgia signed legislation index')
  // Fingerprint of all 352 sorted relative paths on the two 2026 regular pages.
  const digest = fingerprint(all)
  const changed =
    recent.some((path) => !known.includes(path)) ||
    ex.length !== 1 ||
    second.includes('page=2') ||
    extra.includes('page=1') ||
    digest !== '565a0b5c8dc0310344d393caf2894bbbd415dcd86d12d1f9d33ba1961b6a01a9'
  return { changed, stamp: fingerprint([...recent, ...ex, digest]) }
}

export async function georgiaCode(get: Read, raw: Read) {
  const baseline = await get(supplement)
  if (!baseline.startsWith('OFFICIAL CODE OF GEORGIA ANNOTATED 2025 Supplement'))
    throw Error('Wrong Georgia supplement')
  const schedule = slice(baseline, '16-13-25. Schedule I. The controlled substances', 'History.', [
    '(I) Lysergic acid diethylamide',
    '(N) Psilocybin',
    '(P) Tetrahydrocannabinol',
    '(16) The N-substituted benzimidazole',
    '(22) Flubromazolam',
  ])
  if (schedule.length < 18000) throw Error('Truncated Georgia Schedule I')
  const report = await get(georgiaIndex)
  if (
    !report.startsWith('SUMMARY OF GENERAL STATUTES ENACTED') ||
    !report.includes('GENERAL ASSEMBLY OF GEORGIA 2026') ||
    !report.includes('O.C.G.A. INDEX') ||
    !['Act 390; HB 1329', 'Act 476; HB 382', 'Act 712; SB 220'].every((t) => report.includes(t))
  )
    throw Error('Wrong Georgia legislation index')
  const entries = [
    ...report
      .slice(report.indexOf('O.C.G.A. INDEX'))
      .matchAll(/Code Section 16-13-25; ([^.;]{1,50})\s*\.{3,}\s*([HS]B \d+)/g),
  ].map((m) => m[1].trim() + ' ' + m[2])
  const expected = ['amended HB 382', 'amended HB 1329', 'amended SB 220']
  if (!expected.every((row) => entries.includes(row))) throw Error('Missing Georgia amendment')
  const changed = entries.length !== 3 || (report.match(/Code Section 16-13-25;/g) ?? []).length !== 3
  const sessionsCheck = await checkSessions(raw)
  const first = await get(hb1329)
  const second = await get(hb382)
  const third = await get(sb220)
  const specialAct = await get(sb3ex)
  if (
    !first.startsWith('26 LC 65 0071/AP House Bill 1329 (AS PASSED HOUSE AND SENATE)') ||
    !second.startsWith('26 LC 46 1487S/AP House Bill 382 (AS PASSED HOUSE AND SENATE)') ||
    !third.startsWith('26 SB 220/AP Senate Bill 220 ') ||
    !specialAct.startsWith('26 LC 47 4417S Senate Bill 3EX ') ||
    !specialAct.includes('Chapter 2 of Title 21') ||
    !specialAct.includes('SECTION 6.')
  )
    throw Error('Incorrect Georgia act')
  // Keep the signed clauses and their conditions separate from the baseline.
  // Do not synthesize a consolidated code or mark conditional text effective.
  const clauses = [
    slice(first, 'SECTION 1.', 'SECTION 2.', [
      '16-13-25',
      'subparagraph (E) of paragraph (16)',
      'alkyl, halide, cyano',
    ]),
    slice(second, 'SECTION 2.', 'SECTION 4.', [
      '16-13-25',
      'lysergide tartrate',
      'crystalline polymorph',
      'psilocybin',
      'SECTION 3.',
    ]),
    slice(second, 'SECTION 8.', 'SECTION 9.', [
      'Section 2',
      'Section 3',
      'effective only if',
      'Food and Drug Administration',
      'Drug Enforcement Administration',
      '21 U.S.C. Section 812',
    ]),
    slice(third, 'SECTION 3-9.', 'SECTION 3-10.', [
      '16-13-25',
      'subparagraph (P) of paragraph (3)',
      'medical cannabis',
    ]),
  ]
  const review = changed || sessionsCheck.changed || specialAct.includes('16-13-25')
  const note =
    '2025 Schedule I supplement with HB 1329, HB 382 and SB 220 from the 2026 Code index. ' +
    (review
      ? 'The session or amendment list changed. Check for additional legislation. '
      : 'Checked the 2026 regular and special sessions. ') +
    'See the separate HB 382 § 8 check for conditions on LSD and psilocybin provisions.'
  return {
    title: 'Georgia Code · § 16-13-25 · Schedule I and 2026 amendments',
    url: supplement,
    citations,
    partial: review,
    note,
    body: [
      schedule,
      ...clauses,
      sessionsCheck.stamp,
      fingerprint([...entries, first, second, third, specialAct]),
      String(review),
    ].join('\n'),
  }
}
