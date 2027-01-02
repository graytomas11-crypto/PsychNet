import { archiveIndex, archiveStatus } from './mississippi-archive'
import type { Link } from './editions'

// Session laws are separately published from the Code. Match each text to the
// legislature's disposition and look for competing measures in the section index.
const sessions = 'https://billstatus.lbo.ms.gov/sessions'
const documents = 'https://billstatus.ls.state.ms.us/documents'
const measures = {
  MS1: {
    year: 2026,
    approval: '03/13 Approved by Governor',
    chamber: 'SB',
    number: 2117,
    chapter: 325,
    section: '41-29-113',
    title: 'Mississippi · § 41-29-113 · Schedule I',
    anchor: 'psilocybin',
    url: documents + '/2026/html/SB/2100-2199/SB2117SG.htm',
  },
  MS3: {
    year: 2023,
    approval: '03/23 Approved by Governor',
    chamber: 'HB',
    number: 4,
    chapter: 431,
    section: '41-29-117',
    title: 'Mississippi · § 41-29-117 · Schedule III',
    anchor: 'ketamine',
    url: documents + '/2023/html/HB/0001-0099/HB0004SG.htm',
  },
  MSP: {
    year: 2026,
    approval: '03/13 Approved by Governor',
    chamber: 'SB',
    number: 2056,
    chapter: 322,
    section: '41-29-111',
    title: 'Mississippi · SB 2056 · Conditional scheduling',
    anchor: 'crystalline polymorph psilocybin',
    url: documents + '/2026/html/SB/2001-2099/SB2056SG.htm',
  },
} as const

export type Measure = (typeof measures)[keyof typeof measures]
export type Reader = (url: string) => Promise<string>
export type Cleaner = (html: Buffer) => string

// Reject additional pages, unknown statuses and missing rows. Only the expected
// act may be marked Law. A pending measure also merits a review notice.
function checkIndex(m: Measure, year: number, html: string, clean: Cleaner) {
  const context = html.match(/<div class="measure-print-context">([\s\S]*?)<\/div>/)?.[1]
  if (!context || !html.includes('</html>')) return false
  const header = clean(Buffer.from(context))
  const indexDate = header.match(/Page 1 · Indexed (\d{4}-\d{2}-\d{2}) /)?.[1]
  if (
    !header.startsWith(
      `${year} Regular Session Code Section: ${m.section} · Measure List: All Measures · Text Versions: current `,
    ) ||
    !indexDate ||
    !Number.isFinite(Date.parse(indexDate)) ||
    new Date(indexDate).toISOString().slice(0, 10) !== indexDate ||
    indexDate < `${year}-01-01` ||
    indexDate > new Date().toISOString().slice(0, 10)
  )
    return false
  if (html.includes('<h2>No Matching Measures</h2>'))
    return year > m.year && !html.includes('id="measureGrid"')
  const pages = html.match(/<nav class="pagination-bar"[^>]*>([\s\S]*?)<\/nav>/)?.[1]
  const grid = html.match(
    /<table id="measureGrid"[^>]*>[\s\S]*?<tbody[^>]*>([\s\S]*?)<\/tbody>\s*<\/table>/,
  )?.[1]
  if (!grid || !pages || /<a\b/.test(pages) || !pages.includes('class="current-page"')) return false
  const rows = [...grid.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
  if (!rows.length || rows.length !== grid.match(/<tr\b/g)?.length) return false
  const expected = `/sessions/${m.year}/measures/${m.chamber}/${m.number}`
  const seen = new Set<string>()
  for (const [, row] of rows) {
    const path = row.match(/class="measure-title" href="(\/sessions\/\d{4}\/measures\/[SH]B\/\d+)"/)?.[1]
    if (!path?.startsWith(`/sessions/${year}/`) || seen.has(path)) return false
    seen.add(path)
    const badge = path === expected ? 'approved">Law' : 'dead">Dead'
    if (
      row.match(/class="status-badge /g)?.length !== 1 ||
      !row.includes(`class="status-badge status-${badge}</span>`)
    )
      return false
  }
  return year !== m.year || seen.has(expected)
}

export async function mississippi(id: string, get: Reader, raw: Reader, clean: Cleaner) {
  if (!Object.hasOwn(measures, id)) throw Error('Unregistered Mississippi law')
  const m = measures[id as keyof typeof measures]
  const bill = `${m.chamber} ${m.number}`
  const date = `July 1, ${m.year}`
  let statusURL = `${sessions}/${m.year}/measures/${m.chamber}/${m.number}`
  const body = await get(m.url)
  const chamber = m.chamber === 'HB' ? 'House' : 'Senate'
  if (
    !body.includes(`${m.year} Regular Session`) ||
    !body.includes(`${chamber} Bill ${m.number} (As Sent to Governor)`) ||
    !body.includes(m.section) ||
    !body.toLowerCase().includes(m.anchor)
  )
    throw Error('Unexpected Mississippi session law')
  // A substantive conflict on the primary record always requires review.
  // Use the Legislature's XML only when the primary cannot be read.
  const status = await get(statusURL).catch(() => undefined)
  let disposition = false
  if (status === undefined) {
    const alternate = await archiveStatus(m, raw).catch(() => undefined)
    if (alternate) {
      statusURL = alternate.url
      disposition = alternate.approved
    }
  } else {
    disposition =
      status.includes(`${m.year} Regular Session`) &&
      status.includes(` ${bill} Law `) &&
      status.includes('Approved by the Governor Current') &&
      status.includes(`Code Sections ${m.section} A`) &&
      status.includes('Disposition Law') &&
      status.includes(`Effective Date ${date} Chapter ${m.chapter} `)
  }
  const approved =
    disposition && body.includes(`from and after ${date}.`) && Date.now() >= Date.UTC(m.year, 6, 1, 5)
  const current = new Date().getUTCFullYear()
  const citations: Link[] = []
  let through = current
  let indexed = true
  for (let year = m.year; year <= current; year++) {
    const html = await raw(`${sessions}/${year}/measures?codeSection=${m.section}`).catch(
      () => undefined,
    )
    const checked =
      html === undefined
        ? await archiveIndex(m, year, raw, clean, citations).catch(() => false)
        : checkIndex(m, year, html, clean)
    if (checked === 'not-open') through = year - 1
    else if (!checked) {
      indexed = false
      break
    }
  }
  const range =
    m.year === through ? `the ${through} regular session` : `${m.year}–${through} regular sessions`
  const partial = !approved || !indexed
  const note = [
    approved
      ? `${bill} took effect ${date}.`
      : `Verify ${bill} approval and effective date before relying on this text.`,
    indexed
      ? `Checked the § ${m.section} index for ${range} only.`
      : `Review § ${m.section}. Checks for ${range} were incomplete or found another measure requiring review.`,
    ...(through < current
      ? [`The ${current} regular session is not yet listed. Prefilings may be missing.`]
      : []),
    'Special sessions and unindexed changes may be missing.',
    ...(id === 'MSP'
      ? [
          'The rule depends on FDA approval and DEA scheduling of a specific formulation. Neither condition was checked.',
        ]
      : []),
  ].join(' ')
  return {
    body,
    url: m.url,
    title: m.title,
    note,
    partial,
    retryable: partial || undefined,
    citations: citations.length ? citations.slice(0, 16) : undefined,
    related: { title: `${bill} · Legislative record`, url: statusURL },
    edition: `${m.year} ch. ${m.chapter}`,
  }
}
