// Session laws are separately published from the Code. Match each text to the
// legislature's disposition and look for competing measures in the section index.
const sessions = 'https://billstatus.lbo.ms.gov/sessions'
const documents = 'https://billstatus.ls.state.ms.us/documents'
const measures = {
  MS1: {
    year: 2026,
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
    chamber: 'SB',
    number: 2056,
    chapter: 322,
    section: '41-29-111',
    title: 'Mississippi · SB 2056 · Conditional scheduling',
    anchor: 'crystalline polymorph psilocybin',
    url: documents + '/2026/html/SB/2001-2099/SB2056SG.htm',
  },
} as const

type Measure = (typeof measures)[keyof typeof measures]
type Reader = (url: string) => Promise<string>
type Cleaner = (html: Buffer) => string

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
  const statusURL = `${sessions}/${m.year}/measures/${m.chamber}/${m.number}`
  const body = await get(m.url)
  const chamber = m.chamber === 'HB' ? 'House' : 'Senate'
  if (
    !body.includes(`${m.year} Regular Session`) ||
    !body.includes(`${chamber} Bill ${m.number} (As Sent to Governor)`) ||
    !body.includes(m.section) ||
    !body.toLowerCase().includes(m.anchor)
  )
    throw Error('Unexpected Mississippi session law')
  const status = await get(statusURL).catch(() => '')
  const approved =
    status.includes(`${m.year} Regular Session`) &&
    status.includes(` ${bill} Law `) &&
    status.includes('Approved by the Governor Current') &&
    status.includes(`Code Sections ${m.section} A`) &&
    status.includes('Disposition Law') &&
    status.includes(`Effective Date ${date} Chapter ${m.chapter} `) &&
    body.includes(`from and after ${date}.`) &&
    Date.now() >= Date.UTC(m.year, 6, 1, 5)
  const current = new Date().getUTCFullYear()
  const range = m.year === current ? String(current) : `${m.year}–${current}`
  let indexed = true
  for (let year = m.year; year <= current; year++) {
    const html = await raw(`${sessions}/${year}/measures?codeSection=${m.section}`).catch(() => '')
    if (!checkIndex(m, year, html, clean)) {
      indexed = false
      break
    }
  }
  const note = [
    approved
      ? `${bill} took effect ${date}.`
      : `Verify ${bill} approval and effective date before relying on this text.`,
    indexed
      ? `Checked the § ${m.section} index for ${range} regular sessions only.`
      : `Review § ${m.section}. The ${range} regular-session index was incomplete or showed another measure requiring review.`,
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
    partial: !approved || !indexed,
    related: { title: `${bill} · Legislative record`, url: statusURL },
    edition: `${m.year} ch. ${m.chapter}`,
  }
}
