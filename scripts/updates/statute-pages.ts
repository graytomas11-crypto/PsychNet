import type { Edition, Link } from './editions'

type Read = (url: string) => Promise<string>

// Use a publication's own history, not the time of download or the site's
// copyright year, to reject an older version of an already checked section.
function latestYear(years: string[], floor: number) {
  const latest = Math.max(...years.map(Number))
  if (latest < floor || !Number.isInteger(latest) || latest > new Date().getUTCFullYear())
    throw Error('Unverified amendment year')
  return String(latest)
}

export async function kansas(id: 'KS1' | 'KS3', source: Link, get: Read): Promise<Edition> {
  const first = id === 'KS1'
  const digit = first ? '5' : '9'
  const number = '65-410' + digit
  const schedule = first ? 'I' : 'III'
  const section = '065_041_000' + digit
  const revisor = 'https://ksrevisor.gov/statutes/chapters/ch65/' + section + '.html'
  if (source.title !== 'Kansas Statutes § ' + number || source.url !== revisor)
    throw Error('Unexpected Kansas registration')
  // The session-independent route resolves to the legislature's current book.
  const base = 'https://www.kslegislature.gov/'
  const path = '065_000_0000_chapter/065_041_0000_article/' + section + '_section/' + section + '_k'
  const html = base + 'laws/' + path + '/'
  const pdf = base + 'media/statute/' + path + '.pdf'
  const heading =
    number +
    '. Substances included in schedule ' +
    schedule +
    '. (a) The controlled substances listed in this section are included in schedule ' +
    schedule +
    ' '
  const changes = 'History: L. 1972, ch. 234, § ' + digit + ';'
  const ending = first
    ? 'N-propionyl group by another acyl group.'
    : 'depressant effect on the central nervous system.'
  for (const url of [html, pdf, revisor]) {
    try {
      const page = await get(url)
      const start = page.indexOf(heading)
      const history = page.indexOf(changes, start)
      const end = page.indexOf("Revisor's Note", history)
      if (
        start < 0 ||
        page.lastIndexOf(heading) !== start ||
        history - start < (first ? 21000 : 11000) ||
        end < history ||
        end - start > 100000 ||
        !page.slice(start, history).includes(ending)
      )
        continue
      // Include the statutory body and history. Exclude the surrounding
      // navigation, bill proposals, case annotations and related statutes.
      const body = page.slice(start, end).trim()
      const record = page.slice(history, end).trim()
      if (
        !record.includes(first ? 'L. 2026, ch. 157, § 3;' : 'L. 2026, ch. 133, § 3;') ||
        !/; [A-Z][a-z]+\.? \d{1,2}\.$/.test(record) ||
        !body.toLowerCase().includes(first ? 'psiloc' : 'ketamine')
      )
        continue
      const edition = latestYear(
        [...record.matchAll(/L\. (\d{4}), ch\. /g)].map((m) => m[1]),
        2026,
      )
      const inBook = url !== revisor
      if (inBook) {
        const year = /\b(20\d{2}) Kansas Statutes\b/.exec(page.slice(0, start))?.[1]
        if (!year || year < edition || +year > new Date().getUTCFullYear()) continue
      }
      return {
        url,
        title: source.title,
        edition,
        body,
        related: inBook
          ? { title: 'Kansas Office of Revisor of Statutes', url: revisor }
          : { title: 'Kansas Legislature · published section', url: html },
        note:
          'Matches use the ' +
          (url === html
            ? 'Kansas Legislature page'
            : url === pdf
              ? 'Kansas Legislature PDF'
              : 'Revisor’s page') +
          '. The two state publishers differ in some wording. Compare the linked text and amendment history.',
      }
    } catch {
      // All three addresses are determined by the trusted section number.
    }
  }
  throw Error('No complete Kansas section with a current history')
}

export async function texas(source: Link, get: Read): Promise<Edition> {
  const root = 'https://tcss.legis.texas.gov/'
  const chapter = '/HS/htm/HS.481.htm'
  const original = root + 'docs' + chapter
  if (source.url !== original || source.title !== 'Texas Health & Safety Code Ch. 481')
    throw Error('Unexpected Texas registration')
  for (const url of [original, root + 'resources' + chapter]) {
    try {
      const body = await get(url)
      const sections = new Set([...body.matchAll(/Sec\. 481\.(\d+[A-Z]?)\./g)].map((m) => m[1]))
      if (
        !body.startsWith('HEALTH AND SAFETY CODE TITLE 6.') ||
        !body.includes('CHAPTER 481. TEXAS CONTROLLED SUBSTANCES ACT') ||
        body.length < 260000 ||
        body.length > 1000000 ||
        sections.size < 120 ||
        !['001', '002', '102', '103', '104', '105', '354'].every((n) => sections.has(n)) ||
        !body.includes('Sec. 481.354. REPORT.') ||
        !body.includes('Acts 2013, 83rd Leg., R.S., Ch. 1226 (S.B. 1643 )') ||
        !body.includes('Acts 2025, 89th Leg.') ||
        !/psiloc/i.test(body) ||
        !/ketamine/i.test(body)
      )
        continue
      const edition = latestYear(
        [...body.matchAll(/Acts (\d{4}),/g)].map((m) => m[1]),
        2025,
      )
      return {
        title: source.title,
        url,
        body,
        edition,
        ...(url === original
          ? {}
          : {
              related: { title: 'Texas Legislature · chapter reading page', url: original },
              note: 'Checked the complete chapter in the Texas Legislature’s resource collection.',
            }),
      }
    } catch {
      // A navigation shell, error body or partial chapter is not a reading.
    }
  }
  throw Error('No complete Texas chapter with a current history')
}
