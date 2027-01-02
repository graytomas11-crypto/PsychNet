import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { z } from 'zod'
import type { Measure, Reader, Cleaner } from './mississippi'
import type { Link } from './editions'

const archive = 'https://billstatus.ls.state.ms.us'
const directory = archive + '/sessions.htm'
const sessionCalendar = 'https://www.legislature.ms.gov/about-the-capitol/public-galleries/'

// Read typed values as strings to preserve leading zeros. The archive includes
// a static stylesheet and DTD reference. Never resolve these or any entities.
const parser = new XMLParser({
  processEntities: false,
  parseTagValue: false,
  ignoreAttributes: false,
  isArray: (_, path) =>
    typeof path === 'string' &&
    ['HISTORY.ACTION', 'HISTORY.CODESECTIONS', 'LASTACTION.MSRGROUP'].includes(path),
})

function parse(text: string, root: 'HISTORY' | 'LASTACTION'): unknown {
  const doc = text
    .trim()
    .replace(/^<\?xml version="1\.0" encoding="ISO-8859-1"\?>\s*/, '')
    .replace(`<?xml-stylesheet type="text/xsl" href="../../dtds_xslts/${root.toLowerCase()}.xslt"?>`, '')
    .replace(`<!DOCTYPE ${root} SYSTEM "../../dtds_xslts/${root.toLowerCase()}.dtd">`, '')
    .trim()
  if (
    !doc.startsWith(`<${root}>`) ||
    !doc.endsWith(`</${root}>`) ||
    doc.includes('<!') ||
    doc.includes('<?') ||
    XMLValidator.validate(doc) !== true
  )
    throw Error('Invalid Mississippi archive document')
  return parser.parse(doc)[root]
}

const history = z.object({
  YEAR: z.string(),
  SESSION: z.literal('Regular Session'),
  MEASURE: z.object({
    MSR_HS: z.string(),
    MSR_TYPE: z.literal('B'),
    MSR_NUM: z.string(),
    SHORT_MSRID: z.string(),
  }),
  BACKGROUND: z.object({
    DISPOSITION: z.string(),
    EFFECTIVEDATE: z.string().optional(),
    CHAPNUM: z.string().optional(),
  }),
  CODESECTIONS: z.array(z.object({ AFFECT: z.string(), SECTION: z.string(), SECTIONLINK: z.string() })),
  ACTION: z.array(z.object({ ACT_DESC: z.string() })).min(1),
  DOCUMENTS: z.object({
    CURRENT: z.object({ CURRENT_OTHER: z.string() }),
    ASG: z.object({ ASG_OTHER: z.string() }).optional(),
  }),
})

const index = z.strictObject({
  FORMATSESSION: z.string(),
  TITLELINE: z.string(),
  ITEMDESC: z.string(),
  MAINMENULINK: z.literal('../../mainmenu.htm'),
  DATETIMELASTCHG: z.string(),
  MSRGROUP: z
    .array(
      z.object({
        MEASURE: z.string(),
        MEASURELINK: z.string(),
        ACTION: z.string(),
        ACTIONLINK: z.string(),
      }),
    )
    .min(1),
})

function section(m: Measure) {
  const number = m.section.slice(-3)
  return { code: '041-0029-0' + number, file: 'code_sections/041/00290' + number + '.xml' }
}

function bill(year: number, chamber: string, number: number) {
  const id = chamber + String(number).padStart(4, '0')
  const file = `history/${chamber}/${id}.xml`
  return { id, file, year, chamber, number, url: `${archive}/${year}/pdf/${file}` }
}

function matchesHistory(m: Measure, b: ReturnType<typeof bill>, text: string, tabled?: string) {
  const record = history.parse(parse(text, 'HISTORY'))
  const measure = record.MEASURE
  const target = section(m)
  if (
    record.YEAR !== String(b.year) ||
    measure.MSR_HS !== b.chamber[0] ||
    measure.MSR_NUM !== String(b.number) ||
    measure.SHORT_MSRID !== `${b.chamber} ${b.number}` ||
    !record.CODESECTIONS.some(
      (s) => s.AFFECT === 'A' && s.SECTION === target.code && s.SECTIONLINK === '../../' + target.file,
    )
  )
    return false
  const end = record.ACTION.at(-1)!.ACT_DESC
  const details = record.BACKGROUND
  if (tabled) return details.DISPOSITION === 'Dead' && end === tabled
  const path = '../../../..' + new URL(m.url).pathname
  return (
    details.DISPOSITION === 'Law' &&
    details.CHAPNUM === String(m.chapter) &&
    details.EFFECTIVEDATE === `July 1, ${m.year}` &&
    end === m.approval &&
    record.DOCUMENTS.CURRENT.CURRENT_OTHER === path &&
    record.DOCUMENTS.ASG?.ASG_OTHER === path
  )
}

export async function archiveStatus(m: Measure, raw: Reader) {
  const b = bill(m.year, m.chamber, m.number)
  return { url: b.url, approved: matchesHistory(m, b, await raw(b.url)) }
}

function validDay(iso: string) {
  return (
    Number.isFinite(Date.parse(iso)) &&
    new Date(iso).toISOString().slice(0, 10) === iso &&
    iso <= new Date().toISOString().slice(0, 10)
  )
}

// A tabled bill is not necessarily dead. Require its separate final
// disposition. No URL from a downloaded index is ever used as a destination.
async function rows(m: Measure, year: number, xml: string, raw: Reader, links: Link[]) {
  const data = index.parse(parse(xml, 'LASTACTION'))
  const code = section(m).code
  const updated = /^(\d\d)\/(\d\d)\/(\d{4}) at (?:[01]\d|2[0-3]):[0-5]\d$/.exec(data.DATETIMELASTCHG)
  if (
    data.FORMATSESSION !== `${year} Regular Session` ||
    data.TITLELINE !== 'Code Section ' + code ||
    data.ITEMDESC !== code ||
    !updated ||
    Number(updated[3]) < year ||
    !validDay(`${updated[3]}-${updated[1]}-${updated[2]}`)
  )
    return false
  const lastDay = `${updated[3]}-${updated[1]}-${updated[2]}`
  const seen = new Set<string>()
  const expected = year === m.year ? bill(year, m.chamber, m.number).id : undefined
  for (const row of data.MSRGROUP) {
    const key = /^(HB|SB)\s*([1-9]\d{0,3})$/.exec(row.MEASURE)
    const date = /^(\d\d)\/(\d\d) /.exec(row.ACTION)
    if (!key || !date) return false
    const actionDay = `${year}-${date[1]}-${date[2]}`
    if (!validDay(actionDay) || actionDay > lastDay) return false
    const b = bill(year, key[1], Number(key[2]))
    const prefix = `../../../../documents/${year}/pdf/${b.chamber}/`
    if (
      seen.has(b.id) ||
      row.ACTIONLINK !== '../../' + b.file ||
      !row.MEASURELINK.startsWith(prefix) ||
      !new RegExp(`^\\d{4}-\\d{4}/${b.id}[A-Z]{2}\\.pdf$`).test(row.MEASURELINK.slice(prefix.length))
    )
      return false
    seen.add(b.id)
    if (b.id === expected) {
      if (row.ACTION !== m.approval || !row.MEASURELINK.endsWith('SG.pdf')) return false
    } else if (/^\d\d\/\d\d \([HS]\) Tabled$/.test(row.ACTION)) {
      if (!matchesHistory(m, b, await raw(b.url), row.ACTION)) return false
      links.push({ url: b.url, title: `${year} · ${b.chamber} ${b.number} · Final disposition` })
    } else if (!/^\d\d\/\d\d \([HS]\) Died (?:In Committee|On Calendar)$/.test(row.ACTION)) return false
  }
  return !expected || seen.has(expected)
}

// Until the first Tuesday following the first Monday in January, an
// unlisted session is outside the regular-session window. A missing page
// by itself never establishes either the session window or an empty index.
async function beforeSession(year: number, raw: Reader) {
  const first = new Date(Date.UTC(year, 0, 1)).getUTCDay()
  if (Date.now() >= Date.UTC(year, 0, 2 + ((8 - first) % 7))) return false
  const html = (await raw(directory)).replace(/<!--[\s\S]*?-->/g, '')
  const current = /Current Year([\s\S]*?)<\/table>[\s\S]*?Previous Sessions/i.exec(html)?.[1]
  const listing = (n: number) => `href="/${n}/pdf/mainmenu.htm">${n} regular session</a>`
  return Boolean(
    current &&
    current.toLowerCase().includes(listing(year - 1)) &&
    current.match(/regular session/gi)?.length === 1 &&
    !html.toLowerCase().includes(String(year) + ' regular session') &&
    !html.includes('/' + year + '/pdf/') &&
    html.toLowerCase().includes(listing(year - 2)) &&
    /<\/html>\s*$/i.test(html),
  )
}

export async function archiveIndex(
  m: Measure,
  year: number,
  raw: Reader,
  clean: Cleaner,
  links: Link[],
) {
  const { file, code } = section(m)
  const title = `${year} · § ${m.section} · Regular session index`
  const url = `${archive}/${year}/pdf/${file}`
  const xml = await raw(url).catch(() => undefined)
  if (xml !== undefined) {
    links.push({ title, url })
    return rows(m, year, xml, raw, links)
  }
  if (year === m.year) return false
  if (await beforeSession(year, raw)) {
    links.push(
      { title: 'Mississippi · Session directory', url: directory },
      { title: 'Mississippi · Regular session opening date', url: sessionCalendar },
    )
    return 'not-open'
  }
  // The publisher returns a specific message instead of XML for untargeted
  // sections. Confirm the lookup belongs to this year before accepting it.
  const lookup = `${archive}/${year}/pdf/lookup.htm`
  const form = await raw(lookup)
  const action = `${archive}/perl/${year}p_cs.pl`
  if (
    !form.includes(`<TITLE>${year} Regular Session - Lookup</TITLE>`) ||
    !form.includes(`<FORM ACTION="${action}" METHOD=GET>`) ||
    !/<\/html>\s*$/i.test(form)
  )
    return false
  const query = action + '?title=41&chapter=29&section=' + m.section.slice(-3) + '&sub='
  const response = await raw(query)
  links.push({ title, url: query })
  if (!response.includes('<title>Document not found.</title>'))
    return rows(m, year, response, raw, links)
  return (
    /<\/html>\s*$/i.test(response) &&
    !response.includes('<MSRGROUP>') &&
    clean(Buffer.from(response)).startsWith(
      `Code Section ${code} is not found. This code section does not have any measures effecting it during this session.`,
    )
  )
}
