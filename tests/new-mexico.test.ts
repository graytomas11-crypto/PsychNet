import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { newMexico } from '../scripts/updates/new-mexico'

beforeEach((t) => {
  if ('mock' in t) t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-26T00:00:00Z') })
})

function pages(count: number, label: string) {
  return Array.from({ length: count }, (_, i) => label + ' Page ' + (i + 1)).join(' ')
}

const act =
  'ENACTING THE MEDICAL PSILOCYBIN ACT SHORT TITLE.--Sections 1 through 11 SECTION 7. DEPARTMENT--PROGRAM SECTION 13. Section 30-31-6 NMSA 1978 30-31-6. SCHEDULE I. psilocybin, except as provided psilocin, except as provided ' +
  pages(17, 'SJC/SB 219')
const history =
  '2025 Regular Session - SB 219 Title MEDICAL PSILOCYBIN ACT Current Location Chaptered Signed by Governor - Chapter 73 - Apr. 7 No Gov. Vetoes Found'
const rule =
  'Medical Psilocybin Act, Section 26-2D-7 7.35.3.5 EFFECTIVE DATE: December 8, 2026 Medical Psilocybin Act at Sections 26-2D-1 through -11 7.35.3.28 NMAC'
const index =
  ['25 Regular', '25 Special', '25 Special2', '26 Regular', '27 Regular']
    .map((name) => `<A HREF="/Sessions/${encodeURIComponent(name)}/">${name}</A>`)
    .join('') + '</html>'

function table(year: number) {
  const prefix = `Final Table of Changes Session, ${year} New Mexico Statutes Annotated 1978 Compilation `
  const rows =
    year === 2025 ? '30-31- 6 S 219 13 73 A ' + '1 H 2 4 5 A '.repeat(753) : '1 H 2 4 5 A '.repeat(277)
  return prefix + rows + 'Delayed amended'
}

function records() {
  const urls = new Map([
    ['/Sessions/25%20Regular/final/SB0219.pdf', act],
    ['/Legislation/Legislation', history],
    ['/publication/view/rules/9940/', rule],
    ['/Sessions/', index],
    ['/Publications/Session/25/TOC.pdf', table(2025)],
    ['/Publications/Session/26/TOC.pdf', table(2026)],
  ])
  for (const [key, files] of [
    [
      '25%20Special',
      [
        ['HB0001.PDF', 8],
        ['HB0001%20clean.pdf', 8],
        ['HB0002.PDF', 7],
        ['SB0001.PDF', 6],
        ['SB0002.PDF', 2],
        ['SB0003.pdf', 30],
      ],
    ],
    ['25%20Special2', [['HB0001.pdf', 7]]],
  ] as const) {
    const dir = '/Sessions/' + key + '/final/'
    let list = '<A HREF="/">Parent</A>'
    for (const [file, count] of files) {
      list += '<A HREF="' + dir + file + '">' + file + '</A>'
      const label = file.slice(0, 2) + ' ' + Number(file[5])
      urls.set(dir + file, '1 AN ACT 2 RELATING TO HEALTH ' + pages(count, label))
    }
    urls.set(dir, list + '</html>')
  }
  return urls
}

function run(change: (s: string, path: string) => string = (s) => s, urls = records()) {
  const requested = new Set<string>()
  const read = async (url: string) => {
    const { pathname, origin } = new URL(url)
    assert.ok(['https://www.nmlegis.gov', 'https://www.nmhealth.org'].includes(origin))
    requested.add(pathname)
    const text = urls.get(pathname)
    if (!text) throw Error('Unavailable')
    return change(text, pathname)
  }
  return { result: newMexico(read, read), requested }
}

test('New Mexico checks both regular tables, both special sessions, the chapter and rule', async () => {
  const { result, requested } = run()
  const source = await result
  assert.equal(source.partial, false)
  assert.equal(source.body, act)
  assert.equal(source.citations.length, 7)
  assert.equal(requested.size, 15)
  assert.match(source.note, /excludes prefilings/)
})

test('New Mexico requires complete original text and treats broken supporting checks as partial', async () => {
  await assert.rejects(run((s) => s.replace('Page 10', '')).result, /Unexpected/)
  for (const [before, after] of [
    ['Signed by Governor', 'Vetoed'],
    ['26-2D-1 through -11', '26-2D-1 through -8'],
    ['30-31- 6 S 219', '30-31- 6 S 218'],
    ['25%20Special2/', '25%20Special3/'],
    ['</html>', '<a href="/Sessions/26%20Special/">extra</a></html>'],
    ['1 H 2 4 5 A', ''],
    ['25%20Special/final/HB0001.PDF', '25%20Special/final/HB0005.PDF'],
    ['SB 3 Page 23', ''],
    ['SB 2 Page 2', 'SB 2 Page 2 psilocybin'],
  ])
    assert.equal((await run((s) => s.replace(before, after)).result).partial, true, before)
  const unavailable = run((s, p) => {
    if (p.endsWith('/SB0002.PDF')) throw Error('offline')
    return s
  })
  assert.equal((await unavailable.result).partial, true)
  assert.equal((await unavailable.result).retryable, true)
})

test('New Mexico flags later statutory changes and waits for a complete new regular-session table', async (t) => {
  for (const reference of ['30-31- 6', '26- 2D- 2', '26-2D']) {
    const changed = run((s, p) =>
      p.endsWith('26/TOC.pdf') ? s.replace('1 H 2', reference + ' H 2') : s,
    )
    assert.equal((await changed.result).partial, true)
    assert.equal((await changed.result).retryable, undefined)
  }
  t.mock.timers.setTime(Date.parse('2027-05-01T00:00:00Z'))
  assert.equal((await run().result).partial, true)
  const urls = records()
  urls.set('/Publications/Session/27/TOC.pdf', table(2026))
  assert.equal((await run(undefined, urls).result).partial, true)
  urls.set('/Publications/Session/27/TOC.pdf', table(2027))
  assert.equal((await run(undefined, urls).result).partial, false)
})

test('New Mexico distinguishes verified January prefiling from missing or newly published finals', async (t) => {
  t.mock.timers.setTime(Date.parse('2027-01-09T12:00:00Z'))
  const directory = '/Sessions/27%20Regular/final/'
  const urls = records()
  assert.equal((await run(undefined, urls).result).partial, true)
  urls.set(
    directory,
    '<html><body><H1>www.nmlegis.gov - /Sessions/27 Regular/final/</H1><hr><pre><A HREF="/Sessions/27%20Regular/">[To Parent Directory]</A><br><br></pre><hr></body></html>',
  )
  const session = run(undefined, urls)
  const source = await session.result
  assert.equal(source.partial, false)
  assert.match(source.note, /2025–2026/)
  assert.match(source.note, /2027 is pending/)
  assert.equal(session.requested.has('/Publications/Session/27/TOC.pdf'), false)
  assert.ok(source.citations.some((c) => c.url.endsWith(directory)))
  const published = await run(
    (s, p) => (p === directory ? s.replace('</pre>', '<A HREF="HB0001.PDF">HB0001.PDF</A></pre>') : s),
    urls,
  ).result
  assert.equal(published.partial, true)
  assert.equal(published.retryable, undefined)
  urls.set(directory, '<html>Blocked</html>')
  assert.equal((await run(undefined, urls).result).partial, true)
})
