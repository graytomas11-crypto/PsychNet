import { fdaProducts } from './fda-products'
import { entries } from './federal'
import { georgiaIndex } from './georgia-code'
import type { Link } from './editions'
import type { GeorgiaEvidence } from '../../lib/updates'

type Read = (url: string) => Promise<string>
const signed = 'https://gov.georgia.gov/document/2026-signed-legislation/hb-382/download'
const code = 'https://uscode.house.gov/us/usc/t21/s812/'
const ecfr = 'https://www.ecfr.gov/api/versioner/v1/'
const register = 'https://www.federalregister.gov/api/v1/documents.json?'
const targets = {
  lsd: {
    product: 'lysergide tartrate',
    n: 2,
    clause: 'a',
    parent: 'Lysergic acid diethylamide',
    paragraph: 'I',
    terms: ['lysergide', 'lysergic acid diethylamide', 'MM120', 'MM-120', 'DT120', 'LSD-25', 'LSD'],
  },
  psilocybin: {
    product: 'crystalline polymorph psilocybin',
    n: 3,
    clause: 'b',
    parent: 'Psilocybin',
    paragraph: 'N',
    terms: ['psilocybin', 'psilocybine', 'COMP360', 'COMP-360'],
  },
} as const
type Target = keyof typeof targets
const keys = Object.keys(targets) as Target[]

// The signed act carries printed line numbers. Remove them from only the
// relevant clauses. Preserve section numbers, 21 U.S.C. 812 and section 505.
export function actConditions(text: string, summary: string) {
  const cut = (n: number) =>
    text.slice(text.indexOf('SECTION ' + n + '.'), text.indexOf('SECTION ' + (n + 1) + '.'))
  const effective = cut(8).replace(/ 1(?:2[4-9]|3[0-4]) /g, ' ')
  const head = summary.indexOf('Act 476; HB 382 ')
  const end = summary.indexOf(' Act 495;', head)
  const description = summary.slice(head, end)
  if (
    head < 0 ||
    end <= head ||
    !description.includes('16-13-25,') ||
    !description.includes('Effective July 1, 2026, except Sections 2 and 3') ||
    !description.includes('21 U.S.C. Section 812') ||
    !text.includes('House Bill 382 (AS PASSED HOUSE AND SENATE)') ||
    !text.includes('SECTION 9.') ||
    !text.includes('16-13-25')
  )
    throw Error('Georgia act or dates changed')
  for (const k of keys) {
    const { n, product, parent, paragraph, clause } = targets[k]
    const provision = cut(n).replace(/ (?:1[89]|2\d|3[0-3]) (?!U\.S\.C\.)/g, ' ')
    const requirements =
      'approved by the federal Food and Drug Administration under Section 505 of the federal Food, Drug, and Cosmetic Act, scheduled in accordance with its scheduling by the United States Drug Enforcement Administration, and listed in the federal Controlled Substances Act, 21 U.S.C. Section 812'
    if (
      !provision.includes(
        '(' +
          paragraph +
          ') ' +
          parent +
          '. Such term does not include a drug containing ' +
          product +
          ' that is ' +
          requirements,
      ) ||
      !effective.includes(
        '(' +
          clause +
          ') Section ' +
          n +
          ' of this Act shall become effective only if a drug containing ' +
          product +
          ' is ' +
          requirements +
          '.',
      )
    )
      throw Error('Missing or changed Georgia condition for section ' + n)
  }
}

function validDate(date: string, age: number) {
  const ms = Date.parse(date + 'T00:00:00Z')
  return (
    Number.isFinite(ms) &&
    new Date(ms).toISOString().slice(0, 10) === date &&
    ms <= Date.now() &&
    Date.now() - ms < age * 86400000
  )
}

// The Code describes the parent compounds. A reference to a parent alone
// cannot demonstrate that a formulation satisfies the Georgia conditions.
function statute(text: string) {
  const report =
    /Text contains those laws in effect through Public Law (\d+-\d+) \(([A-Z][a-z]+ \d{1,2}, \d{4})\)(, except for Public Law \d+-\d+)?\./.exec(
      text,
    )
  if (!report || !text.includes('§812. Schedules of controlled substances'))
    throw Error('Unknown US Code edition')
  const asOf = new Date(report[2] + ' UTC').toISOString().slice(0, 10)
  if (!validDate(asOf, 90)) throw Error('Stale US Code edition')
  const first = text.indexOf('Schedule I (a)')
  const second = text.indexOf('Schedule II (a)', first)
  const schedule = text.slice(first, second)
  if (
    first < 0 ||
    second <= first ||
    !schedule.includes('(9) Lysergic acid diethylamide.') ||
    !schedule.includes('(15) Psilocybin.')
  )
    throw Error('US Code listing requires review')
  return { asOf, exception: report[3]?.replace(', except for ', '') }
}

async function rules(raw: Read, today: string) {
  const [y, m, d] = today.split('-')
  const params = {
    'conditions[agencies][]': 'drug-enforcement-administration',
    'conditions[type][]': 'RULE',
    'conditions[publication_date][gte]': '2026-01-01',
    'conditions[publication_date][lte]': today,
    order: 'newest',
    per_page: '1000',
  }
  const range =
    'published from 01/01/2026 to ' +
    m +
    '/' +
    d +
    '/' +
    y +
    ', from Drug Enforcement Administration, and of type Rule'
  const all = JSON.parse(await raw(register + new URLSearchParams(params)))
  // Independently confirm the agency, date window and response shape. An
  // empty or unrecognized response is not a successful negative search.
  if (
    all.description !== 'Documents ' + range ||
    !Array.isArray(all.results) ||
    all.count < 30 ||
    all.results.length !== all.count ||
    all.total_pages !== 1 ||
    !all.results.every(
      (r: { type: string; publication_date: string; agencies: { slug: string }[] }) =>
        r.type === 'Rule' &&
        r.publication_date >= '2026-01-01' &&
        r.publication_date <= today &&
        r.agencies.some((a) => a.slug === 'drug-enforcement-administration'),
    )
  )
    throw Error('Incomplete DEA rule index')
  const found = { lsd: false, psilocybin: false }
  const links: Link[] = []
  for (const k of keys) {
    const term = targets[k].terms.map((s) => '"' + s + '"').join(' OR ')
    const query = new URLSearchParams({ ...params, 'conditions[term]': term })
    const page = JSON.parse(await raw(register + query))
    if (
      page.description !== "Documents matching '" + term + "', " + range ||
      !Number.isSafeInteger(page.count) ||
      page.count < 0 ||
      (page.count === 0 &&
        page.results !== undefined &&
        (!Array.isArray(page.results) || page.results.length))
    )
      throw Error('Unverified DEA search')
    found[k] =
      page.count > 0 ||
      all.results.some((row: { title: string; abstract?: string }) =>
        targets[k].terms.some((t) => {
          const s = (row.title + ' ' + (row.abstract ?? '')).toLowerCase()
          return t === 'LSD' ? /\blsd\b/i.test(s) : s.includes(t.toLowerCase())
        }),
      )
    links.push({ title: 'DEA rules · ' + targets[k].product + ' search', url: register + query })
  }
  return { found, count: all.count, links }
}

export async function georgiaConditions(get: Read, raw: Read, screen = fdaProducts) {
  const body = await get(signed)
  actConditions(body, await get(georgiaIndex))
  const today = new Date().toISOString().slice(0, 10)
  const cfrDate = JSON.parse(await raw(ecfr + 'titles.json')).titles.find(
    (t: { number: number }) => t.number === 21,
  )?.up_to_date_as_of
  if (typeof cfrDate !== 'string' || !validDate(cfrDate, 14))
    throw Error('Missing or stale DEA schedule')
  const xml = await raw(ecfr + 'full/' + cfrDate + '/title-21.xml?part=1308&chapter=II')
  const table = entries(xml)
  if (!table.lsd || !table.psilocybin) throw Error('Missing federal entry')
  const usc = await get(code)
  const { asOf, exception } = statute(usc)
  const registerResult = await rules(raw, today)
  const fda = await screen()
  function signals(k: Target) {
    const drug = targets[k]
    const extra = drug.terms.filter((t) => t.toLowerCase() !== drug.parent.toLowerCase() && t !== 'LSD')
    const reference = (xml + ' ' + usc).toLowerCase()
    const extraListing =
      extra.some((t) => reference.includes(t.toLowerCase())) || reference.includes(drug.product)
    return {
      fda: fda[k],
      dea: registerResult.found[k],
      schedule: table[k].schedule !== 'I' || extraListing,
    }
  }
  const conditions: GeorgiaEvidence = {
    lsd: signals('lsd'),
    psilocybin: signals('psilocybin'),
    fdaExport: fda.asOf,
    latestSubmission: fda.latestSubmission,
    reportDate: fda.latestReport,
    directDatabase: fda.directDatabase,
    products: fda.products,
    applications: fda.applications,
    withoutProducts: fda.missing,
    deaRules: registerResult.count,
    deaThrough: today,
    ecfr: cfrDate,
    usc: asOf,
    exception,
  }
  const partial = keys.some((k) => Object.values(conditions[k]).some(Boolean))
  return {
    body,
    url: signed,
    title: 'Georgia · Act 476 (HB 382) · Conditional effective dates',
    partial,
    conditions,
    note: 'July 1, 2026 is the general effective date. Sections 2 and 3 each require FDA approval under § 505, DEA scheduling and federal listing under 21 U.S.C. § 812 for the specified product. The two conditions operate independently.',
    citations: [
      { title: 'Georgia · § 8(a) and (b), signed act', url: signed + '#page=6' },
      { title: 'Legislative Counsel · Act 476 effective dates', url: georgiaIndex + '#page=18' },
      { title: 'Drugs@FDA · application data', url: fda.url },
      {
        title: fda.directDatabase
          ? 'FDA · product and submission tables'
          : 'FDA · latest monthly report checked',
        url: fda.reportUrl,
      },
      {
        title: '21 CFR Part 1308 · schedules checked',
        url: ecfr + 'full/' + cfrDate + '/title-21.xml?part=1308&chapter=II',
      },
      { title: 'U.S. House · 21 U.S.C. § 812', url: code },
      ...registerResult.links,
    ],
  }
}
