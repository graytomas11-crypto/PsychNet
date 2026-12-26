import { z } from 'zod'
import { unsafe } from '../../lib/safety'

// Restrict results to PubMed. The core response includes linked publication
// notices. Abstracts are used only to disambiguate acronyms and never saved.
const terms: Record<string, string[]> = {
  psilocybin: ['psilocybin'],
  mdma: ['MDMA', 'methylenedioxymethamphetamine'],
  lsd: ['lysergic acid diethylamide', 'LSD', 'LSD-25'],
  ketamine: ['ketamine', 'racemic ketamine'],
  ibogaine: ['ibogaine'],
  dmt: ['N N dimethyltryptamine', 'dimethyltryptamine', 'DMT'],
  mescaline: ['mescaline'],
  ayahuasca: ['ayahuasca'],
  '5-meo-dmt': ['5-MeO-DMT', '5 methoxy N N dimethyltryptamine', 'mebufotenin', '5MeODMT', 'GH001'],
  esketamine: ['esketamine', 'S-ketamine', 'Spravato'],
}
export const pmid = /^[1-9]\d{0,8}$/
const pubmed = (id: string) => 'https://pubmed.ncbi.nlm.nih.gov/' + id + '/'
const publicationDay = z.iso.date()
const link = z.object({ type: z.string(), id: z.string().optional(), source: z.string().optional() })
const record = z.object({
  source: z.literal('MED'),
  pmid: z.string().regex(pmid),
  title: z.string(),
  abstractText: z.string().optional(),
  doi: z.string().optional(),
  firstIndexDate: z.string().optional(),
  firstPublicationDate: z.string().optional(),
  pubTypeList: z.object({ pubType: z.array(z.string()) }).optional(),
  commentCorrectionList: z.object({ commentCorrection: z.array(link) }).optional(),
  journalInfo: z
    .object({
      journal: z
        .object({ medlineAbbreviation: z.string().optional(), title: z.string().optional() })
        .optional(),
    })
    .optional(),
})
type ResearchRecord = z.infer<typeof record>
const response = z.object({
  hitCount: z.number().int().nonnegative(),
  resultList: z.object({ result: z.array(record) }),
})
type NoticeType = 'Retraction' | 'Expression of concern' | 'Correction' | 'Update'
interface Notice {
  id: string
  type: NoticeType
  url: string
}
interface Item {
  id: string
  title: string
  url: string
  date: string
  journal: string
  kind: string
  doi?: string
  firstIndexed?: string
}
interface Status {
  checkedAt: string | null
  status: 'ok' | 'partial' | 'unavailable' | 'stale'
}
interface PublicationGroup extends Status {
  url: string
  items: Item[]
  note?: string
}
interface Audit extends Status {
  notices: Notice[]
  checked: number
  total: number
}
export interface ResearchFeed {
  checkedAt: string
  compounds: Record<string, PublicationGroup>
  audit: Audit
}

export function literatureQuery(slug: string, day: string) {
  const title = terms[slug].map((t) => 'TITLE:"' + t + '"').join(' OR ')
  return (
    'SRC:MED AND (' +
    title +
    ') AND FIRST_PDATE:[' +
    (Number(day.slice(0, 4)) - 10) +
    '-01-01 TO ' +
    day +
    '] sort_date:y'
  )
}

function clean(value: string) {
  return value
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/<\/?(?:i|b|sub|sup|em|strong)>/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const analogue = /\b5[- ]*(?:meo|methoxy)[- ]*(?:n\s*,\s*n[- ]*)?(?:dimethyltryptamine|dmt)\b/gi
export function matchesCompound(slug: string, title: string, abstract = '') {
  const str = title.toLowerCase().replace(/[−‐‑–—]/g, '-')
  const context = str + ' ' + abstract.toLowerCase()
  switch (slug) {
    case '5-meo-dmt':
      return (
        str.search(analogue) >= 0 ||
        /\bmebufotenin\b/.test(str) ||
        (/\bgh001\b/.test(str) && /dimethyltryptamine|psychedelic|mebufotenin|5-meo-dmt/.test(context))
      )
    case 'dmt': {
      const stripped = str
        .replace(analogue, '')
        .replace(
          /\b\d+[- ]*(?:aco|ho|hydroxy|methoxy|meo|phosphoryloxy)[- ]*(?:n\s*,\s*n[- ]*)?(?:dimethyltryptamine|dmt)\b/g,
          '',
        )
      return (
        /\bdimethyltryptamine\b/.test(stripped) ||
        (/\bdmt\b/.test(stripped) &&
          /psychedelic|hallucinogen|tryptamine|ayahuasca|5-ht2a/.test(context))
      )
    }
    case 'lsd':
      return (
        /\blysergic acid diethylamide\b/.test(str) ||
        (/\blsd\b/.test(str) && /lysergic|psychedelic|hallucinogen|5-ht2a/.test(context))
      )
    case 'mdma':
      return /\b(?:mdma|methylenedioxymethamphetamine)\b/.test(str)
    case 'esketamine':
      return /\b(?:esketamine|spravato|\(?s\)?[- ]ketamine)\b/.test(str)
    case 'ketamine':
      return /\bketamine\b/.test(str.replace(/\b\(?s\)?[- ]ketamine\b/g, ''))
    default:
      return Object.hasOwn(terms, slug) && new RegExp('\\b' + slug + '\\b').test(str)
  }
}

function noticeKind(value: string): NoticeType | undefined {
  if (/retract|withdrawn|withdrawal of publication/i.test(value)) return 'Retraction'
  if (/expression of concern/i.test(value)) return 'Expression of concern'
  if (/errat(?:um|a)|correction|corrigendum|corrected and republished/i.test(value)) return 'Correction'
  if (/update (in|of)|republished (in|from)|superseded/i.test(value)) return 'Update'
}
export function noticesFor(article: ResearchRecord): Notice[] {
  const notices: Notice[] = []
  for (const n of article.commentCorrectionList?.commentCorrection ?? []) {
    const type = noticeKind(n.type)
    if (type)
      notices.push({
        id: article.pmid,
        type,
        url: pubmed(n.source === 'MED' && n.id && pmid.test(n.id) ? n.id : article.pmid),
      })
  }
  const types = article.pubTypeList?.pubType.join(' ') ?? ''
  const title = clean(article.title)
  const type =
    noticeKind(types) ??
    (/^(?:\[?retracted|retraction|withdrawn|erratum|correction|expression of concern|corrigendum)/i.test(
      title,
    )
      ? noticeKind(title)
      : undefined)
  if (type && !notices.some((n) => n.type === type))
    notices.push({ id: article.pmid, type, url: pubmed(article.pmid) })
  return notices
}

const kinds = [
  'Randomized Controlled Trial',
  'Meta-Analysis',
  'Systematic Review',
  'Clinical Trial',
  'Observational Study',
  'Case Reports',
  'Review',
  'Journal Article',
]
function publication(article: ResearchRecord, slug: string, day: string): Item | null {
  const title = clean(article.title)
  const date = article.firstPublicationDate
  const journalInfo = article.journalInfo?.journal
  const journal = clean(journalInfo?.medlineAbbreviation || journalInfo?.title || '')
  const types = article.pubTypeList?.pubType ?? []
  if (
    !date ||
    !publicationDay.safeParse(date).success ||
    date > day ||
    !journal ||
    journal.length > 250 ||
    !title ||
    title.length > 550
  )
    return null
  if (!matchesCompound(slug, title, article.abstractText) || noticesFor(article).length) return null
  if (
    types.some((t) => /preprint|editorial|comment|news|letter|duplicate publication/i.test(t)) ||
    /^(?:reply|comment|response to|author reply)\b|: research summary\.?$/i.test(title)
  )
    return null
  // Preserve bibliographic descriptors such as "single-dose trial".
  // Never expose amounts, instructions, commercial links or markup.
  if (
    /[<>\p{Cc}\p{Cf}]|https?:|www\./iu.test(title + journal) ||
    /\d\s*(?:[μµmun]?g|milligrams?|micrograms?|grams?|ml)\b|\bhow to\b/iu.test(title) ||
    /biosynth|bioproduc|semisynth|total synthesis|deconstruction of|protocol for|\bstep[- ]by[- ]step|\b(?:making|sourcing|growing|recipe|procurement|produc(?:e|tion|ing))\b/iu.test(
      title,
    ) ||
    unsafe(title.replace(/\bdoses?\b/gi, 'regimen'))
  )
    return null
  const kind = kinds.find((k) => types.includes(k))
  if (!kind) return null
  return {
    id: article.pmid,
    url: pubmed(article.pmid),
    date,
    title,
    journal,
    kind,
    ...(article.doi && /^10\.\d{4,9}\/[^<>\s]{1,210}$/i.test(article.doi) ? { doi: article.doi } : {}),
    ...(article.firstIndexDate &&
    article.firstIndexDate <= day &&
    publicationDay.safeParse(article.firstIndexDate).success
      ? { firstIndexed: article.firstIndexDate }
      : {}),
  }
}

export function readRecords(raw: unknown, limit: number) {
  const result = response.parse(raw)
  if (!result.hitCount || result.resultList.result.length !== Math.min(result.hitCount, limit))
    throw Error('Incomplete records')
  return result.resultList.result
}

export function selectPublications(records: ResearchRecord[], slug: string, day: string) {
  const ids = new Set<string>(),
    dois = new Set<string>()
  const items = records
    .map((r) => publication(r, slug, day))
    .filter((item): item is Item => !!item)
    .sort((a, b) => b.date.localeCompare(a.date) || Number(b.id) - Number(a.id))
  return items
    .filter((item) => {
      if (ids.has(item.id) || (item.doi && dois.has(item.doi.toLowerCase()))) return false
      ids.add(item.id)
      if (item.doi) dois.add(item.doi.toLowerCase())
      return true
    })
    .slice(0, 15)
}

export async function refreshResearch(
  slugs: string[],
  ids: string[],
  checkedAt: string,
  fetchRecords: (query: string, limit: number) => Promise<ResearchRecord[]>,
  previous?: ResearchFeed,
): Promise<ResearchFeed> {
  if (new Set(slugs).size !== Object.keys(terms).length || slugs.some((s) => !Object.hasOwn(terms, s)))
    throw Error('Check compound search vocabulary')
  if (!ids.length || ids.some((id) => !pmid.test(id))) throw Error('Invalid curated PubMed IDs')
  const day = checkedAt.slice(0, 10)
  const compounds: ResearchFeed['compounds'] = {}
  for (const slug of slugs) {
    const query = literatureQuery(slug, day)
    const url = 'https://europepmc.org/search?query=' + encodeURIComponent(query)
    try {
      const items = selectPublications(await fetchRecords(query, 50), slug, day)
      if (!items.length) throw Error('No usable results')
      compounds[slug] = { url, checkedAt, status: 'ok', items }
    } catch {
      const last = previous?.compounds?.[slug]
      compounds[slug] =
        last?.items.length && last.checkedAt
          ? {
              ...last,
              status: 'stale',
              note: 'Latest check failed. Showing the last successful search.',
            }
          : {
              url,
              checkedAt: null,
              status: 'unavailable',
              items: [],
              note: 'No verified response. Check the linked search.',
            }
    }
  }
  let audit: Audit
  try {
    const rows: ResearchRecord[] = []
    for (let i = 0; i < ids.length; i += 50) {
      const batch = ids.slice(i, i + 50)
      const query = 'SRC:MED AND (' + batch.map((id) => 'EXT_ID:' + id).join(' OR ') + ')'
      rows.push(...(await fetchRecords(query, 50)))
    }
    const found = new Set(rows.map((row) => row.pmid))
    const notices = rows.filter((r) => ids.includes(r.pmid)).flatMap(noticesFor)
    const missing = ids.filter((id) => !found.has(id))
    if (missing.length === ids.length) throw Error('No curated records found')
    notices.push(...(previous?.audit?.notices ?? []).filter((n) => missing.includes(n.id)))
    audit = {
      checkedAt,
      total: ids.length,
      checked: ids.length - missing.length,
      status: missing.length ? 'partial' : 'ok',
      notices,
    }
  } catch {
    const old = previous?.audit
    audit = old?.checkedAt
      ? { ...old, status: 'stale' }
      : { checkedAt: null, status: 'unavailable', checked: 0, total: ids.length, notices: [] }
  }
  return { checkedAt, compounds, audit }
}
