import { createHash } from 'node:crypto'

// The Board republishes its lawbook at one URL. Its page numbers may shift
// between revisions, so find the actual sections rather than using the index.
export const lawbook = 'https://www.pharmacy.ca.gov/laws_regs/lawbook.pdf'
// Bridge the two existing July 2026 raw Board digests to the same sections
// after layout normalization. New editions are compared by their own text.
const sections = {
  '11054': {
    schedule: 'I',
    legacy: 'v1:5f91558897505cdf16e96e489099d453e93b35dd98314d3b5c5232545c6033f3',
    normalized: 'ca-v1:82bde4f0babd67fb03b47a03052a524d368b46b528b5672cf3286ea2a0002dcb',
    next: '11055. Schedule II Controlled Substances',
    minimum: 5800,
    anchor: 'Psilocybin.',
    tail: '(3) N-Ethylamphetamine, including its salts.',
  },
  '11056': {
    schedule: 'III',
    legacy: 'v1:1b2c8bc6680b84b3473a8662e5a259cb27e5aa8497ec929060e8a2084785d2fe',
    normalized: 'ca-v1:7e4aad7712c64fdbc1ba84c956975b670019ea468af5837db1c37d056b84cc6d',
    next: '11057. Schedule IV Controlled Substances',
    minimum: 4100,
    anchor: '(g) Ketamine.',
    tail: 'in a drug product approved by the federal Food and Drug Administration.',
  },
} as const
type CaliforniaSection = keyof typeof sections

// Keep punctuation, case and numbers. The Board uses round brackets, straight
// quotes and double hyphens, and omits a hyphen at three chemical line breaks.
function canonical(body: string) {
  return body
    .replace(/\s+/g, '')
    .replace(/\[/g, '(')
    .replace(/\]/g, ')')
    .replace(/[“”]/g, '"')
    .replace(/’/g, "'")
    .replace(/--|[—–]/g, '-')
    .replace(/alpha-methylphenethylamine/g, 'alphamethylphenethylamine')
    .replace(/5H-pyrido/g, '5Hpyrido')
}

export function californiaBaseline(prior?: string) {
  return Object.values(sections).find((s) => s.legacy === prior)?.normalized ?? prior
}

function digest(body: string) {
  return 'ca-v1:' + createHash('sha256').update(canonical(body)).digest('hex')
}

function validateBody(body: string, number: CaliforniaSection) {
  const { schedule, minimum, anchor, tail } = sections[number]
  if (
    !body.startsWith(
      '(a) The controlled substances listed in this section are included in Schedule ' + schedule + '.',
    ) ||
    canonical(body).length < minimum ||
    !body.includes(anchor) ||
    !body.endsWith(tail) ||
    /\b110\d\d\. Schedule|Health and Safety Code section|Source: Section/.test(body)
  )
    throw Error('Incomplete California statutory text')
}

function extract(text: string, number: CaliforniaSection) {
  const { schedule, next } = sections[number]
  const heading = number + '. Schedule ' + schedule + ' Controlled Substances '
  const offset = text.lastIndexOf(heading)
  const end = text.indexOf(next, offset)
  const year = /^(\d{4}) LAWBOOK FOR PHARMACY\b/.exec(text)?.[1]
  if (!year || offset < 0 || end <= offset) throw Error('Missing California lawbook section')
  const section = text.slice(offset + heading.length, end)
  const pages = [...section.matchAll(/\b(\d{3,4}) Rev (\d{1,2})\/(\d{4})\b/g)]
  const page = Number(pages[0]?.[1])
  const month = Number(pages[0]?.[2])
  // The 2027 volume was published in December 2026. Date the reading
  // from the revision on its pages, independently of the cover.
  const revision = pages[0]?.[3]
  const edition = revision + String(month).padStart(2, '0')
  const now = new Date().toISOString().slice(0, 7).replace('-', '')
  if (
    !page ||
    !revision ||
    (revision !== year && !(month === 12 && Number(revision) + 1 === Number(year))) ||
    month < 1 ||
    month > 12 ||
    edition < '202607' ||
    edition > now ||
    pages.some((p, i) => Number(p[1]) !== page + i || Number(p[2]) !== month || p[3] !== revision)
  )
    throw Error('Invalid California lawbook edition or page sequence')
  const body = section
    .replace(/\b\d{3,4} Rev \d{1,2}\/\d{4}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  validateBody(body, number)
  return { body, page, edition, year }
}

function comparison(text: string, number: CaliforniaSection) {
  const heading = 'Health and Safety Code section ' + number + ' '
  const end = text.indexOf('Source: Section ' + number + ' ')
  const stamp = /\baccessed ([A-Z][a-z]{2,8})\.? (\d{1,2}), (\d{4})\)/.exec(text.slice(end, end + 460))
  if (!text.startsWith(heading) || end <= heading.length || !stamp)
    throw Error('Missing or undated California comparison section')
  const months = 'January February March April May June July August September October November December'
  const month = months
    .split(' ')
    .findIndex(
      (name) =>
        stamp[1] === name ||
        stamp[1] === name.slice(0, 3) ||
        (name === 'September' && stamp[1] === 'Sept'),
    )
  const date = new Date(Date.UTC(Number(stamp[3]), month, Number(stamp[2])))
  if (month < 0 || date.getUTCDate() !== Number(stamp[2]) || date.getTime() > Date.now())
    throw Error('Invalid California comparison date')
  const body = text.slice(heading.length, end).trim()
  validateBody(body, number)
  return { body, asOf: date.toISOString().slice(0, 10) }
}

export type PriorCalifornia = {
  checkedAt: string | null
  edition?: string
  digest?: string
  copyAsOf?: string
}

export async function california(
  number: CaliforniaSection,
  get: (url: string) => Promise<string>,
  previous?: PriorCalifornia,
) {
  const related = {
    title: 'Public.Law · HSC § ' + number,
    url: 'https://california.public.law/codes/health_and_safety_code_section_' + number,
  }
  let book: string
  try {
    book = await get(lawbook)
  } catch (unavailable) {
    // Only a download failure permits a copy-only reading. A malformed
    // official section or an older Board revision must not be masked.
    const text = await get(related.url).catch(() => {
      throw unavailable
    })
    const copy = comparison(text, number)
    const hash = digest(copy.body)
    const priorHash = californiaBaseline(previous?.digest)
    if (
      copy.asOf.slice(0, 7).replace('-', '') < (previous?.edition ?? '202607') ||
      (previous?.copyAsOf && copy.asOf < previous.copyAsOf) ||
      (previous?.checkedAt && hash !== priorHash)
    )
      throw Error('California copy differs or predates the last verified reading')
    return {
      ...related,
      body: copy.body,
      digest: hash,
      // Preserve the Board revision floor separately from the copy date.
      edition: previous?.edition,
      copyAsOf: copy.asOf,
      related: { title: 'California Board of Pharmacy · lawbook', url: lawbook },
      note:
        'The Board lawbook was unavailable. Only the Public.Law copy dated ' +
        copy.asOf +
        ' was checked. Verify later amendments against the official text.',
      partial: true,
      retryable: true,
    }
  }
  const { body, page, edition, year } = extract(book, number)
  const url = lawbook + '#page=' + page
  const label = edition.slice(0, 4) + '-' + edition.slice(4)
  const title = 'California Board of Pharmacy · HSC § ' + number + ' · ' + label
  let retryable: true | undefined
  let copyAsOf = previous?.copyAsOf
  let partial = true
  let note: string
  try {
    const copy = comparison(await get(related.url), number)
    if (copyAsOf && copy.asOf < copyAsOf) throw Error('Older California comparison')
    copyAsOf = copy.asOf
    if (canonical(body) !== canonical(copy.body))
      note = 'The Public.Law copy dated ' + copy.asOf + ' differs. Matches use the Board text.'
    else if (copy.asOf.slice(0, 7) < label)
      note = 'The matching Public.Law copy dated ' + copy.asOf + ' predates this edition.'
    else {
      partial = false
      note =
        'Section text matched the Public.Law copy dated ' +
        copy.asOf +
        ' after formatting normalization.'
    }
  } catch {
    retryable = true
    note = 'The Public.Law comparison could not be verified. Matches use the Board text.'
  }
  note = year + ' Board lawbook revised ' + label + '. ' + note + ' Later amendments may apply.'
  return { body, digest: digest(body), url, title, edition, copyAsOf, note, partial, retryable, related }
}
