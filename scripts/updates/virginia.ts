import type { Edition, Link } from './editions'

type Load = (url: string) => Promise<string>
type Config = { section: string; schedule: string; minimum: number; history: string }

const rules = {
  VA1: { section: '54.1-3446', schedule: 'I', minimum: 37000, history: '54-524.84:4' },
  VA3: { section: '54.1-3450', schedule: 'III', minimum: 9600, history: '54-524.84:8' },
}
const base = 'https://law.lis.virginia.gov/'
const opening = 'The controlled substances listed in this section are included in Schedule '
const tail = 'may exclude chapters whose provisions have expired.'

// Both official representations contain the same section text and history.
// Exclude the page-level navigation, print labels and today's date so a
// representation change alone does not look like a statutory amendment.
function complete(body: string, rule: Config) {
  if (
    !body.startsWith(opening + rule.schedule + ': 1. ') ||
    body.length < rule.minimum ||
    body.length > 200000 ||
    body.indexOf(opening) !== body.lastIndexOf(opening) ||
    !body.includes('1972, c. 798, § ' + rule.history + ';') ||
    !body.endsWith(tail)
  )
    throw Error('Incomplete Virginia section')
  return body
}
export async function virginia(
  id: keyof typeof rules,
  source: Link,
  get: Load,
  raw: Load,
  clean: (data: Buffer) => string,
): Promise<Edition> {
  const rule = rules[id]
  const url = base + 'vacode/title54.1/chapter34/section' + rule.section + '/'
  const api = base + 'api/CoVSectionsGetSectionDetailsJson/' + rule.section + '/'
  if (source.url !== url || source.title !== 'Code of Virginia § ' + rule.section)
    throw Error('Virginia registration mismatch')
  try {
    const html = await get(url)
    const marker = '§ ' + rule.section + ' . Schedule ' + rule.schedule + '. '
    const start = html.indexOf(marker + opening)
    if (start < 0 || !html.slice(0, start).includes('Chapter 34. Drug Control Act'))
      throw Error('Virginia heading missing')
    const end = html.indexOf(tail, start)
    if (end < 0 || html.indexOf(opening, start + marker.length + 1) !== -1)
      throw Error('Ambiguous Virginia section')
    const body = complete(html.slice(start + marker.length, end + tail.length), rule)
    return { url, title: source.title, body }
  } catch {
    // The public section API is another rendering by the state itself.
    // Never supply a URL, section or chapter identifier from remote data.
    const content = await raw(api)
    if (content.length > 400000) throw Error('Unexpected Virginia API size')
    const data = JSON.parse(content)
    const rows = data?.ChapterList
    if (
      data?.TitleNumber !== '54.1' ||
      !Array.isArray(rows) ||
      rows.length !== 1 ||
      rows[0]?.ChapterNum !== '34' ||
      rows[0]?.ChapterName !== 'Drug Control Act' ||
      rows[0]?.ArticleNum !== '5' ||
      rows[0]?.SectionNumber !== rule.section ||
      rows[0]?.SectionRange !== '§ ' + rule.section ||
      rows[0]?.SectionTitle !== 'Schedule ' + rule.schedule ||
      typeof rows[0]?.Body !== 'string'
    )
      throw Error('Unexpected Virginia section identity')
    const body = complete(clean(Buffer.from(rows[0].Body)), rule)
    return {
      title: source.title,
      url,
      body,
      related: { title: 'Virginia Law · official section data', url: api },
      note: 'Checked the full section and its legislative history through the Virginia Law data service. The main link opens the state’s reading view.',
    }
  }
}
