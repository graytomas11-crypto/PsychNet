type Read = (url: string) => Promise<string>
type Clean = (html: Buffer) => string
type Reading = {
  body: string
  url: string
  title: string
  note: string
  partial: boolean
  related?: { title: string; url: string }
  edition: string
}

// The Indiana Register's "Current" route uses the final entry in its public
// edition list. The live edition can already carry next year's number.
const indiana = 'https://drxya2s1hkmtl.cloudfront.net/api/'
async function indianaRule(first: boolean, raw: Read, clean: Clean): Promise<Reading> {
  const editions = JSON.parse(await raw(indiana + 'adminCodeEditions')).iar_iac_edition_list
  if (!Array.isArray(editions)) throw Error('No Indiana Register edition index')
  const latest = editions.at(-1)
  const year = latest?.edition_year
  if (
    !Number.isInteger(year) ||
    year < 2026 ||
    year > new Date().getUTCFullYear() + 1 ||
    latest.folder_name !== 'iac' + year ||
    editions.some((e) => e.edition_year > year)
  )
    throw Error('Invalid Indiana Register edition')

  const article = JSON.parse(
    await raw(
      indiana +
        'adminCodeArticle?doc_stage=public&edition_year=' +
        year +
        '&title_num=856&article_num=2',
    ),
  ).iar_iac_article_doc
  if (
    article?.edition_year !== year ||
    article.title_num !== '856' ||
    article.article_num !== '2' ||
    article.agency_name !== 'Indiana Board of Pharmacy' ||
    article.article_name !== 'ARTICLE 2. CONTROLLED SUBSTANCES' ||
    typeof article.doc_html !== 'string'
  )
    throw Error('Wrong Indiana Register article')

  const section = first ? 2 : 4
  const name = first ? 'I' : 'III'
  const cite = '856 IAC 2-2-' + section
  // Links in the table of contents and in other rules repeat the citations.
  const marker = (n: number) => '<h1 id="856-2-2-' + n + '">'
  const html: string = article.doc_html
  const start = html.indexOf(marker(section))
  const end = html.indexOf(marker(section + 1))
  if (start < 0 || end <= start || html.lastIndexOf(marker(section)) !== start)
    throw Error('Missing Indiana schedule boundary')
  const body = clean(Buffer.from(html.slice(start, end)))
  if (
    !body.startsWith(cite + ' Schedule ' + name + ' Authority:') ||
    !body.includes('Affected: IC 35-48-2-' + section * 2 + ' Sec. ' + section + '.') ||
    !body.includes('Schedule ' + name + ' shall consist of') ||
    body.length < (first ? 10000 : 5000)
  )
    throw Error('Incomplete Indiana schedule')

  return {
    body,
    url: 'https://iar.iga.in.gov/code/current/856/2#856-2-2-' + section,
    title: 'Indiana Board of Pharmacy · ' + cite + ' · Schedule ' + name,
    note: 'Indiana Register current edition (' + year + '). The state viewer requires JavaScript.',
    partial: false,
    related: {
      title: 'Cornell LII copy · may lag the state',
      url: 'https://www.law.cornell.edu/regulations/indiana/856-IAC-2-2-' + section,
    },
    edition: String(year),
  }
}

// Use the state publication bucket's HTTPS path endpoint. Only the edition
// digits come from the index. Never request an arbitrary URL from its HTML.
const tennessee = 'https://s3.amazonaws.com/publications.tnsosfiles.com/rules/0940/'
async function tennesseeRule(first: boolean, get: Read, raw: Read): Promise<Reading> {
  const index = await raw(tennessee + '0940.htm')
  const link =
    /<a\s+href=["'](?:\.\.\/){3}rules\/0940\/0940-06\/0940-06-01\.(\d{8})\.pdf["']>\s*0940-06-01\s*<\/a>/gi
  const entries = [...index.matchAll(link)]
  if (
    !index.includes('Tennessee Secretary of State') ||
    !index.includes('Official Compilation of Rules and Regulations') ||
    entries.length !== 1
  )
    throw Error('Missing or ambiguous Tennessee publication')
  const edition = entries[0][1]
  const date = edition.slice(0, 4) + '-' + edition.slice(4, 6) + '-' + edition.slice(6)
  const day = new Date(date + 'T00:00:00Z')
  if (
    !Number.isFinite(day.getTime()) ||
    day.toISOString().slice(0, 10) !== date ||
    day.getTime() > Date.now() ||
    edition < '20261220'
  )
    throw Error('Invalid Tennessee publication date')

  const pdf = tennessee + '0940-06/0940-06-01.' + edition + '.pdf'
  const text = await get(pdf)
  const section = first ? 1 : 3
  const name = first ? 'I' : 'III'
  const next = first ? 'II' : 'IV'
  const cite = '0940-06-01-.0' + section
  const start = text.indexOf(cite + ' CONTROLLED SUBSTANCES IN SCHEDULE ' + name + '.')
  const end = text.indexOf(
    '0940-06-01-.0' + (section + 1) + ' CONTROLLED SUBSTANCES IN SCHEDULE ' + next + '.',
  )
  const body = text.slice(start, end).trim()
  if (
    !text.startsWith(
      'RULES OF THE TENNESSEE DEPARTMENT OF MENTAL HEALTH AND SUBSTANCE ABUSE SERVICES',
    ) ||
    !text.includes('CHAPTER 0940-06-01 CONTROLLED SUBSTANCES') ||
    start < 0 ||
    end <= start ||
    !body.includes('(1) Schedule ' + name + ' consists of the drugs') ||
    !body.includes('Authority: T.C.A.') ||
    !body.includes('Administrative History:') ||
    body.length < (first ? 20000 : 7000)
  )
    throw Error('Incomplete Tennessee schedule')

  // Recalculate the target page when a new compilation changes pagination.
  const month = day.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' })
  const footer = new RegExp(month + ', ' + day.getUTCFullYear() + ' \\(Revised\\) (\\d+)\\b', 'g')
  const pageNumbers = [...text.matchAll(footer)]
  if (
    !pageNumbers.length ||
    pageNumbers.some((p, i) => Number(p[1]) !== i + 1) ||
    pageNumbers.at(-1)!.index < end
  )
    throw Error('Tennessee edition or page numbering mismatch')
  const page = 1 + pageNumbers.filter((p) => p.index < start).length
  // Pagination changes in another rule should not alter this rule's digest.
  const content = body
    .replace(footer, ' ')
    .replace(/CONTROLLED SUBSTANCES CHAPTER 0940-06-01 \(Rule 0940-06-01-\.0[13], continued\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return {
    body: content,
    url: pdf + '#page=' + page,
    title: 'Tennessee Rule ' + cite + ' · Schedule ' + name,
    note: 'Tennessee Secretary of State compilation dated ' + date + '.',
    partial: false,
    edition,
  }
}

export async function rule(id: string, get: Read, raw: Read, clean: Clean): Promise<Reading> {
  if (id === 'IN1' || id === 'IN3') return indianaRule(id === 'IN1', raw, clean)
  if (id === 'TN1' || id === 'TN3') return tennesseeRule(id === 'TN1', get, raw)
  throw Error('Unknown schedule')
}
