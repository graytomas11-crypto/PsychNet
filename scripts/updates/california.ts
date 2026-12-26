// The Board republishes its lawbook at one URL. Its page numbers may shift
// between revisions, so find the actual sections rather than using the index.
const lawbook = 'https://www.pharmacy.ca.gov/laws_regs/lawbook.pdf'
const sections = {
  '11054': {
    schedule: 'I',
    next: '11055. Schedule II Controlled Substances',
    minimum: 5800,
    anchor: 'Psilocybin.',
    tail: '(3) N-Ethylamphetamine, including its salts.',
  },
  '11056': {
    schedule: 'III',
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

function extract(text: string, number: CaliforniaSection) {
  const { schedule, next, minimum, anchor, tail } = sections[number]
  const heading = number + '. Schedule ' + schedule + ' Controlled Substances '
  const offset = text.lastIndexOf(heading)
  const end = text.indexOf(next, offset)
  const year = /^(\d{4}) LAWBOOK FOR PHARMACY\b/.exec(text)?.[1]
  if (!year || offset < 0 || end <= offset) throw Error('Missing California lawbook section')
  const section = text.slice(offset + heading.length, end)
  const pages = [...section.matchAll(/\b(\d{3,4}) Rev (\d{1,2})\/(\d{4})\b/g)]
  const page = Number(pages[0]?.[1])
  const month = Number(pages[0]?.[2])
  const edition = year + String(month).padStart(2, '0')
  const now = new Date().toISOString().slice(0, 7).replace('-', '')
  if (
    !page ||
    month < 1 ||
    month > 12 ||
    edition < '202607' ||
    edition > now ||
    pages.some((p, i) => Number(p[1]) !== page + i || Number(p[2]) !== month || p[3] !== year)
  )
    throw Error('Invalid California lawbook edition or page sequence')
  const body = section
    .replace(/\b\d{3,4} Rev \d{1,2}\/\d{4}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (
    !body.startsWith(
      '(a) The controlled substances listed in this section are included in Schedule ' +
        schedule +
        '.',
    ) ||
    canonical(body).length < minimum ||
    !body.includes(anchor) ||
    !body.endsWith(tail) ||
    /\b110\d\d\. Schedule/.test(body)
  )
    throw Error('Incomplete California statutory text')
  return { body, page, edition }
}

function comparison(text: string, number: CaliforniaSection) {
  const heading = 'Health and Safety Code section ' + number + ' '
  const end = text.indexOf('Source: Section ' + number + ' ')
  const stamp = /\baccessed ([A-Z][a-z]{2,8})\.? (\d{1,2}), (\d{4})\)/.exec(text.slice(end))
  if (!text.startsWith(heading) || end <= heading.length || !stamp)
    throw Error('Missing or undated California comparison section')
  const months =
    'January February March April May June July August September October November December'
  const month = months
    .split(' ')
    .findIndex(
      (name) =>
        stamp[1] === name ||
        stamp[1] === name.slice(0, 3) ||
        (name === 'September' && stamp[1] === 'Sept'),
    )
  const date = new Date(Date.UTC(Number(stamp[3]), month, Number(stamp[2])))
  if (month < 0 || date.getUTCDate() !== Number(stamp[2]) || date.getTime() > Date.now() + 86400000)
    throw Error('Invalid California comparison date')
  return { body: text.slice(heading.length, end), asOf: date.toISOString().slice(0, 10) }
}

export async function california(number: CaliforniaSection, get: (url: string) => Promise<string>) {
  const { body, page, edition } = extract(await get(lawbook), number)
  const url = lawbook + '#page=' + page
  const label = edition.slice(0, 4) + '-' + edition.slice(4)
  const title = 'California Board of Pharmacy · HSC § ' + number + ' · ' + label
  const related = {
    title: 'Public.Law · HSC § ' + number,
    url: 'https://california.public.law/codes/health_and_safety_code_section_' + number,
  }
  let partial = true
  let note: string
  try {
    const copy = comparison(await get(related.url), number)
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
    note = 'The Public.Law comparison could not be verified. Matches use the Board text.'
  }
  note = 'Board lawbook revised ' + label + '. ' + note + ' Later amendments may apply.'
  return { body, url, title, edition, note, partial, related }
}
