type Read = (url: string) => Promise<string>

const legislature = 'https://www.nmlegis.gov'
const sessions = legislature + '/Sessions/'
const url = sessions + '25%20Regular/final/SB0219.pdf'
const title = 'New Mexico Medical Psilocybin Act'
const history = legislature + '/Legislation/Legislation?chamber=S&legtype=B&legno=219&year=25'
const rule = 'https://www.nmhealth.org/publication/view/rules/9940/'

// The legislature keeps separate final directories for the two 2025 special
// sessions. Require the complete published lists, including the clean copy.
// The value is the verified page count. New entries require a fresh review.
const special = [
  {
    'HB0001%20clean.pdf': 8,
    'HB0001.PDF': 8,
    'HB0002.PDF': 7,
    'SB0001.PDF': 6,
    'SB0002.PDF': 2,
    'SB0003.pdf': 30,
  },
  { 'HB0001.pdf': 7 },
]
const directories = ['25%20Special', '25%20Special2']
const specialURLs = directories.map((name) => sessions + name + '/final/')

function allPages(text: string, count: number) {
  const pages = [...text.matchAll(/\bPage (\d+)\b/g)]
  return pages.length === count && pages.every((m, i) => Number(m[1]) === i + 1)
}

function relevant(text: string) {
  const normalized = text.replace(/[‐‑‒–—−]/g, '-').replace(/\s*-\s*/g, '-')
  return /\b26-2D\b|\b30-31-6\b|psiloc|\bLaws 2025, Chapter 73\b/i.test(normalized)
}

async function checkSpecial(i: number, get: Read, raw: Read) {
  const html = await raw(specialURLs[i])
  const prefix = '/Sessions/' + directories[i] + '/final/'
  const files = Object.entries(special[i])
  const links = [...html.matchAll(/<a\s+href="([^"]+)"/gi)].map((m) => m[1])
  if (
    !html.includes('</html>') ||
    links.length !== files.length + 1 ||
    !files.every(([name]) => links.includes(prefix + name))
  )
    return false
  for (const [name, count] of files) {
    const body = await get(specialURLs[i] + name)
    const bill = name.slice(0, 2) + ' ' + Number(name.slice(2, 6))
    if (
      !body.startsWith('1 AN ACT 2 RELATING TO') ||
      !body.includes(bill) ||
      !allPages(body, count) ||
      relevant(body)
    )
      return false
  }
  return true
}

// Final tables identify amendments by statutory citation. The initial act
// assigned §§ 1–11 a short title but the schedule amendment is § 13. Tax
// provisions in § 12 are outside the check, including the parallel HB 218.
function regularTable(body: string, year: number) {
  const text = body.replace(/\s*-\s*/g, '-')
  const entries = text.match(/ [SH] \d+ \d+ \d+ [RANC/D]+\b/g)?.length ?? 0
  // The confirmed tables contain 754 and 277 parseable amendment entries.
  // Treat a revised or truncated historical index as requiring review.
  const expected = year === 2025 ? 754 : year === 2026 ? 277 : undefined
  if (
    (expected ? entries !== expected : entries < 100) ||
    !body.startsWith('Final Table of Changes ') ||
    !body.includes('Session, ' + year + ' ') ||
    !body.includes('New Mexico Statutes Annotated 1978 Compilation') ||
    !body.endsWith('Delayed amended')
  )
    return false
  if (year !== 2025) return !relevant(text)
  const original = '30-31-6 S 219 13 73 A '
  return text.includes(original) && !relevant(text.replace(original, ''))
}

export async function newMexico(get: Read, raw: Read) {
  const body = await get(url)
  if (
    !body.includes('ENACTING THE MEDICAL PSILOCYBIN ACT') ||
    !body.includes('SHORT TITLE.--Sections 1 through 11') ||
    !body.includes('SECTION 7. DEPARTMENT--PROGRAM') ||
    !body.includes('SECTION 13. Section 30-31-6 NMSA 1978') ||
    !body.includes('30-31-6. SCHEDULE I.') ||
    !body.includes('psilocybin, except as provided') ||
    !body.includes('psilocin, except as provided') ||
    !body.includes('SJC/SB 219 Page 17') ||
    !allPages(body, 17)
  )
    throw Error('Unexpected New Mexico act')

  const year = new Date().getUTCFullYear()
  const tables = Array.from({ length: year - 2024 }, (_, i) => {
    const y = 2025 + i
    return {
      title: `New Mexico · ${y} final table of changes`,
      url: legislature + '/Publications/Session/' + String(y).slice(-2) + '/TOC.pdf',
    }
  })
  const citations = [
    { title: 'SB 219 · Legislative history', url: history },
    { title: 'Department of Health · 7.35.3 NMAC', url: rule },
    { title: 'Legislature · Session directory', url: sessions },
    ...specialURLs.map((url, i) => ({ title: `2025 special session ${i + 1} · Final texts`, url })),
    ...tables,
  ]
  const limitation =
    'The check excludes prefilings, the separate tax provision and changes missing from state indexes.'
  const review = (reason: string, retryable = false) => ({
    body,
    url,
    title,
    citations,
    partial: true,
    retryable: retryable || undefined,
    note: reason + ' ' + limitation,
  })
  try {
    const [record, implementation, list] = await Promise.all([get(history), get(rule), raw(sessions)])
    if (
      !record.includes('2025 Regular Session - SB 219') ||
      !record.includes('Title MEDICAL PSILOCYBIN ACT') ||
      !record.includes('Current Location Chaptered') ||
      !record.includes('Signed by Governor - Chapter 73 - Apr. 7') ||
      !record.includes('No Gov. Vetoes Found')
    )
      return review('Verify the Chapter 73 approval record.')
    if (
      !implementation.includes('7.35.3.5 EFFECTIVE DATE: December 8, 2026') ||
      !implementation.includes('Medical Psilocybin Act, Section 26-2D-7') ||
      !implementation.includes('Medical Psilocybin Act at Sections 26-2D-1 through -11') ||
      !implementation.includes('7.35.3.28 NMAC') ||
      Date.now() < Date.UTC(2026, 11, 8, 7)
    )
      return review('Verify the statutory references in the implementing rule.')

    // Only regular sessions up to the current year should have final tables.
    // Any additional special or extraordinary session needs independent review.
    const folders = [...list.matchAll(/href="\/Sessions\/(\d{2}[^"/]*)\/"/gi)]
      .filter(([, name]) => Number(name.slice(0, 2)) >= 25 && Number(name.slice(0, 2)) <= year - 2000)
      .map(([, name]) => name)
    const expected = [...directories, ...tables.map((_, i) => 25 + i + '%20Regular')]
    if (
      year < 2026 ||
      !list.includes('</html>') ||
      expected.length !== folders.length ||
      !expected.every((name) => folders.includes(name))
    )
      return review('Review the legislature’s session list for missing or additional sessions.')
    // During prefiling the next year's folder exists before a table does.
    // Only a complete, empty legislative directory qualifies for the exception.
    let through = year
    if (year > 2026 && new Date().getUTCMonth() === 0) {
      const prefix = '/Sessions/' + String(year).slice(-2) + '%20Regular/'
      const final = {
        title: year + ' regular session · Final texts',
        url: legislature + prefix + 'final/',
      }
      const html = await raw(final.url)
      if (
        !html.includes('/Sessions/' + String(year).slice(-2) + ' Regular/final/</H1>') ||
        !html.includes('</pre><hr></body></html>')
      )
        return review('Verify the current regular session directory.')
      const files = html.match(/<pre>([\s\S]*?)<\/pre>/)?.[1].trim()
      if (files === '<A HREF="' + prefix + '">[To Parent Directory]</A><br><br>') {
        through--
        tables.pop()
        citations[citations.length - 1] = final
      } else {
        citations.push(final)
        return review(
          'New final texts may be available. Check the current regular session for amendments.',
        )
      }
    }
    for (const [i, table] of tables.entries()) {
      if (!regularTable(await get(table.url), 2025 + i))
        return review(`Check the ${2025 + i} final table for changes or missing entries.`)
    }
    for (const i of special.keys()) {
      if (!(await checkSpecial(i, get, raw)))
        return review(`Review the final texts for 2025 special session ${i + 1}.`)
    }
    return {
      body,
      url,
      title,
      citations,
      partial: false,
      retryable: undefined,
      note: `Chapter 73 · Checked §§ 26-2D-1 through 11 and 30-31-6 against the implementing rule, 2025–${through} regular-session tables and both 2025 special sessions. ${through < year ? year + ' is pending. No final texts were listed. ' : ''}${limitation}`,
    }
  } catch {
    return review(
      'A supporting record was unavailable. Verify subsequent changes to the original act.',
      true,
    )
  }
}
