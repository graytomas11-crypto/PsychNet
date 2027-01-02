import { kansas, texas } from './statute-pages'
import { virginia } from './virginia'
import { newMexico } from './new-mexico'
import { georgiaCode } from './georgia-code'
import { georgiaConditions } from './georgia-conditions'
import type { GeorgiaEvidence } from '../../lib/updates'
import { california, type PriorCalifornia } from './california'
import { mississippi } from './mississippi'
import { rule } from './rules'

export type Link = { url: string; title: string }
export type Edition = Link & {
  body: string
  digest?: string
  copyAsOf?: string
  edition?: string
  related?: Link
  note?: string
  partial?: boolean
  citations?: Link[]
  conditions?: GeorgiaEvidence
  retryable?: boolean
}
type Read = (url: string) => Promise<string>
type Clean = (html: Buffer) => string

// Only identifiers are taken from publisher indexes. Resolve them against
// known, fixed origins, never against a URL in a prior publication.
function day(y: string, m: string, d: string) {
  const iso = y + '-' + m.padStart(2, '0') + '-' + d.padStart(2, '0')
  if (new Date(iso).toISOString().slice(0, 10) !== iso || iso > new Date().toISOString().slice(0, 10))
    throw Error('Invalid or future edition')
  return iso
}

export async function resolveEdition(
  id: string,
  source: Link,
  get: Read,
  raw: Read,
  clean: Clean,
  previous?: PriorCalifornia,
): Promise<Edition> {
  if (id === 'KS1' || id === 'KS3') return kansas(id, source, get)
  if (id === 'TX481') return texas(source, get)
  if (id === 'VA1' || id === 'VA3') return virginia(id, source, get, raw, clean)
  if (id === 'NM219') return newMexico(get, raw)
  if (id === 'GACODE') return georgiaCode(get, raw)
  if (id === 'GA382') return georgiaConditions(get, raw)
  if (id === 'CA1' || id === 'CA3') return california(id === 'CA1' ? '11054' : '11056', get, previous)
  if (['IN1', 'IN3', 'TN1', 'TN3'].includes(id)) return rule(id, get, raw, clean)
  if (['MS1', 'MS3', 'MSP'].includes(id)) return mississippi(id, get, raw, clean)
  if (id === 'CO') {
    const base = 'https://content.leg.colorado.gov/agencies/office-legislative-legal-services/'
    const index = base + 'colorado-revised-statutes'
    const list = await raw(index)
    const year = [
      ...list.matchAll(
        /href="\/agencies\/office-legislative-legal-services\/(20\d\d)-crs-titles-download"/g,
      ),
    ]
      .map((m) => m[1])
      .sort()
      .at(-1)
    if (!year || +year < 2026 || +year > new Date().getUTCFullYear())
      throw Error('Unknown Colorado edition')
    const titles = base + year + '-crs-titles-download'
    const html = await raw(titles)
    const url = 'https://olls.info/crs/crs' + year + '-title-18.htm'
    if (!html.includes('href="' + url + '"') || !html.includes(year + ' CRS Titles for Download'))
      throw Error('Unlisted title')
    const body = await get(url)
    if (!body.includes('TITLE 18 CRIMINAL CODE') || !body.includes('18-18-203') || body.length < 500000)
      throw Error('Wrong Colorado title')
    return {
      url,
      body,
      title: 'Colorado Revised Statutes · Title 18, ' + year,
      edition: year,
      related: { url: titles, title: 'Colorado General Assembly · published titles' },
      note: 'Listed by the legislature for ' + year + '. Check later session laws for amendments.',
    }
  }
  if (id === 'UT') {
    const base = 'https://le.utah.gov/xcode/Title58/Chapter37/'
    const index = base + '58-37.html'
    const html = await raw(index)
    const match = /var versionDefault\s*=\s*"(C58-37_\d{8}(\d{4})(\d\d)(\d\d))"/.exec(html)
    if (!match || !html.includes("'" + match[1] + ".html','Current Version','" + match[1] + "'"))
      throw Error('No current Utah version')
    const asOf = day(match[2], match[3], match[4])
    const url = base + match[1] + '.pdf'
    const body = await get(url)
    if (
      !body.includes(
        'Effective ' +
          Number(match[3]) +
          '/' +
          Number(match[4]) +
          '/' +
          match[2] +
          ' Chapter 37 Controlled Substances',
      ) ||
      !body.includes('58-37-101') ||
      body.length < 50000
    )
      throw Error('Utah version mismatch')
    return {
      url,
      body,
      title: 'Utah Code · Chapter 58-37',
      edition: asOf,
      note:
        'The legislature lists this version as current. Chapter effective ' +
        asOf +
        '. Check individual section dates.',
      related: { url: index, title: 'Utah Legislature · current version' },
    }
  }
  if (id === 'CT') {
    const base = 'https://eregulations.ct.gov/eRegsPortal/Browse/'
    const index = base + 'RCSA/Title_21aSubtitle_21a-243_HTML/'
    const html = await raw(index)
    const ids = new Set(
      [
        ...html.matchAll(/"SubjectMatterPdfGUID":"\{([\dA-F]{8}-(?:[\dA-F]{4}-){3}[\dA-F]{12})\}"/gi),
      ].map((m) => m[1]),
    )
    if (!html.includes('"SubjectMatterDisplayTitle":"21a-243"') || ids.size !== 1)
      throw Error('Ambiguous regulation index')
    const url = base + 'getDocument?guid=%7B' + [...ids][0] + '%7D'
    const body = await get(url)
    const stamp = /Revised: (\d{4})-(\d{1,2})-(\d{1,2})/.exec(body)
    if (
      !stamp ||
      !body.includes('Designation of Controlled Drugs') ||
      !body.includes('Sec. 21a-243-18.') ||
      body.length < 15000
    )
      throw Error('Wrong Connecticut rule')
    const edition = day(stamp[1], stamp[2], stamp[3])
    return {
      url,
      body,
      title: source.title,
      edition,
      note:
        'State eRegulations text revised ' + edition + '. The separate enforcement guide is advisory.',
    }
  }
  if (id === 'NM3') {
    const index = 'https://www.nmhealth.org/about/asd/cmo/rules/publications/'
    const html = await raw(index)
    const current =
      /href="\/publication\/view\/rules\/(\d{3,8})\/"[^>]*>7\.35\.3 NMAC Approved Rule</.exec(html)
    if (!current) throw Error('No approved New Mexico rule')
    const url = 'https://www.nmhealth.org/publication/view/rules/' + current[1] + '/'
    const body = await get(url)
    const date = /7\.35\.3\.5 EFFECTIVE DATE: ([A-Za-z]+ \d{1,2}, \d{4})/.exec(body)
    if (
      !date ||
      !body.includes('7.35.3.4 DURATION: Permanent.') ||
      !body.includes('7.35.3.28') ||
      !body.includes('26-2D-7')
    )
      throw Error('Wrong NM approved rule')
    const stamp = new Date(date[1] + ' UTC').toISOString()
    const edition = day(stamp.slice(0, 4), stamp.slice(5, 7), stamp.slice(8, 10))
    return {
      url,
      body,
      title: source.title,
      edition,
      note:
        'Department of Health implementing rule effective ' +
        edition +
        '. Individual provisions may have later dates.',
      related: { url: index, title: 'New Mexico Department of Health · rule publications' },
    }
  }
  if (id === 'MD1' || id === 'MD3') {
    const html = await raw(source.url)
    const section = /<div id="StatuteText">([\s\S]+?)<\/html>/i.exec(html)
    if (!section) throw Error('No Maryland statutory body')
    const body = clean(Buffer.from(section[1]))
    const number = id === 'MD1' ? '402' : '404'
    if (
      !body.includes('5-' + number + '.') ||
      !body.includes('Schedule ' + (id === 'MD1' ? 'I' : 'III') + ' consists') ||
      !body.includes('(b)')
    )
      throw Error('Unexpected Maryland law')
    return {
      ...source,
      body,
      note: 'The statute incorporates a federal schedule subject to state exceptions. Individual substances may be listed by reference.',
    }
  }
  throw Error('Unknown publisher')
}
