import { federalText, versioner } from './schedule'
import { govInfoUrl } from './govinfo'
import { resolveEdition, type Link, type Edition } from './editions'
import { illinoisPage, readSection, type Section, type Reading } from './sections'
import type { Verification } from '../../lib/updates'
import { execFile, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import laws from '../../data/statutes.json'
import states from '../../data/states.json'

export type Source = {
  title: string
  url: string
  kind: string
  anchor: string
  resolver?: string
  requires?: string[]
  related?: Link
  guide?: Link & { anchor: string }
  note?: string
  annual?: number
  section?: Section
}
type Status = 'ok' | 'partial' | 'stale' | 'unavailable'
type Page = Pick<Source, 'title' | 'url'> & {
  status: Status
  checkedAt: string | null
  changedAt?: string
  matches: string[]
  digest?: string
  terms?: Record<string, string>
  note?: string
  verification?: Verification
  conditions?: Edition['conditions']
  citations?: Link[]
  retryable?: boolean
  resolver?: string
  edition?: string
  guide?: Page
  related?: Link
}
type State = { checkedAt: string | null; status: Status; sources: Page[]; note?: string }
export type Feed = { checkedAt: string; states: Record<string, State> }
const registry: Record<string, Source[]> = laws
const file = 'public/updates/laws.json'
const run = promisify(execFile)
const maxBuffer = 20_000_000
const notes: Record<string, string> = {
  edition: 'Dated edition. Later amendments may be published separately.',
  enactment: 'Enacted text. Check the consolidated code for later changes.',
  guidance: 'Agency guidance. Check the underlying law for current rules.',
  republication: 'Third-party copy. Verify the current edition with the state.',
}

// Only literal names and aliases. A mixture, isomer or positional analogue
// cannot be identified from the name of the parent compound alone.
const aliases: Record<string, RegExp> = {
  psilocybin: /\bpsilocybin(?:e)?\b/i,
  mdma: /(?<![a-z0-9]-)\b(?:mdma|(?:3,\s*4[- ]*)?methylenedioxy[- ]*(?:n[- ]*)?meth(?:yl)?[- ]*amphetamine)\b/i,
  lsd: /\b(?:lsd(?:-25)?|lysergic acid diethylamide|lysergide)\b/i,
  ketamine: /(?<![a-z0-9]-)\bketamine\b/i,
  ibogaine: /\bibogaine\b/i,
  dmt: /(?<![a-z0-9]-)(?<![a-z0-9]- )(?<!methoxy )\b(?:(?:n,\s*n[- ]*)?dimethyltryptamine|dmt)\b/i,
  mescaline: /\bmescalin(?:e)?\b/i,
  ayahuasca: /\bayahuasca\b/i,
  '5-meo-dmt':
    /\b(?:5[- ]*(?:meo[- ]*dmt|methoxy[- ]*(?:n,\s*n[- ]*)?dimethyltryptamine)|mebufotenin)\b/i,
  esketamine: /\b(?:esketamine|spravato|s-ketamine)\b/i,
}

export function matchedTerms(text: string) {
  const terms: Record<string, string> = {}
  const normalized = text
    .replace(/[‐‑‒–—−]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
  for (const [key, re] of Object.entries(aliases)) {
    const term = re.exec(normalized)?.[0]
    if (term) terms[key] = term
  }
  return terms
}

export function lawText(data: Buffer) {
  let text: string
  if (data.subarray(0, 4).toString() === '%PDF') {
    text = execFileSync('pdftotext', ['-layout', '-', '-'], {
      encoding: 'utf8',
      input: data,
      timeout: 30000,
      maxBuffer,
      stdio: 'pipe',
    })
  } else {
    // Several state sites publish HTML in UTF-16LE.
    const utf16 = data[1] === 0 || data.readUInt16LE(0) === 0xfeff
    text = data
      .toString(utf16 ? 'utf16le' : 'utf8')
      .replace(/<(style|script|head|noscript|nav|footer)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
      .replace(/<[^<>]+>/g, ' ')
      .replace(/&(?:nbsp|ensp|emsp|thinsp);/gi, ' ')
      .replace(/&(?:ndash|mdash|hyphen);/gi, '-')
      .replace(/&#(x[\da-f]+|\d+);/gi, (_, n: string) => {
        const value = Number.parseInt(n.replace(/^x/i, '0x'))
        return value <= 0x10ffff ? String.fromCodePoint(value) : ' '
      })
  }
  return text
    .replace(/\u00ad/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

async function fetchBytes(url: string) {
  if (new URL(url).hostname === 'www.ilga.gov') {
    try {
      return await illinoisPage(url)
    } catch {
      /* Retry against the system's normal HTTPS chain below. */
    }
  }
  const { stdout } = await run(
    'curl',
    [
      '-q',
      '-fsSL',
      '--compressed',
      '--proto',
      '=https',
      '--proto-redir',
      '=https',
      '--max-filesize',
      String(maxBuffer),
      '--max-time',
      '50',
      '--connect-timeout',
      '15',
      '--max-redirs',
      '5',
      '-A',
      'PsychNet/2.0 (+https://github.com/graytomas11-crypto/PsychNet)',
      url,
    ],
    { encoding: 'buffer', maxBuffer, timeout: 55000 },
  )
  // Older legislature HTML sometimes uses single-byte punctuation.
  if (
    ['www.akleg.gov', 'olls.info', 'billstatus.ls.state.ms.us'].includes(new URL(url).hostname) &&
    stdout.subarray(0, 4).toString() !== '%PDF' &&
    stdout.toString('utf8').includes('\uFFFD')
  )
    return Buffer.from(new TextDecoder('windows-1252').decode(stdout))
  return stdout
}

// Reuse shared PDFs and indexes only within this run. Failed requests are
// evicted. Never reuse a previous day's content as a successful fetch.
function reuse(read: (url: string) => Promise<string>) {
  const seen = new Map<string, Promise<string>>()
  return (url: string) => {
    if (
      ![
        'www.legis.ga.gov',
        'gov.georgia.gov',
        'www.nmhealth.org',
        'www.pharmacy.ca.gov',
        's3.amazonaws.com',
        'drxya2s1hkmtl.cloudfront.net',
        'billstatus.lbo.ms.gov',
      ].includes(new URL(url).hostname)
    )
      return read(url)
    const prior = seen.get(url)
    if (prior) return prior
    const item = read(url).catch((error) => {
      seen.delete(url)
      throw error
    })
    seen.set(url, item)
    return item
  }
}
const download = reuse(async (url) => lawText(await fetchBytes(url)))
const rawIndex = reuse(async (url) =>
  url === govInfoUrl || url.startsWith(versioner)
    ? federalText(url)
    : (await fetchBytes(url)).toString('utf8'),
)
export function registered(source: Source, page: Page) {
  return source.resolver
    ? source.resolver === page.resolver || (!page.resolver && page.url === source.url)
    : page.url === source.url || page.url === source.section?.copy
}

// Filter recurring site chrome, including the WV rendering timer and MA weather.
// A digest change is a document review signal. It does not prove a change of law.
export function documentDigest(text: string) {
  const content = text
    .replace(/^.{1,240}?Search Statutes:/i, '')
    .replace(/^Skip to Content [A-Za-z]+ \d{1,2}, \d{4} \| .{1,35}?(?=The \d+\w+ General)/i, '')
    .replace(/Drug Control Act \d{1,2}\/\d{1,2}\/\d{4} §/g, 'Drug Control Act §')
    .replace(
      /^[A-Za-z]+, [A-Za-z]+ \d{1,2}, \d{4} Facebook Twitter YouTube West Virginia Code/,
      'West Virginia Code',
    )
    .replace(/Loading Articles \d+\.\d+ Bill History/g, 'Bill History')
  return 'v1:' + createHash('sha256').update(content).digest('hex')
}

async function compareCopies(
  source: Source,
  section: Section,
  previous: Page | undefined,
  get: typeof download,
): Promise<Page> {
  const { url, title } = source
  async function read(isCopy: boolean): Promise<Reading | undefined> {
    try {
      return readSection(section, await get(isCopy ? section.copy : url), isCopy)
    } catch {
      return undefined
    }
  }
  const [official, copy] = await Promise.all([read(false), read(true)])
  const current = official ?? copy
  const before = previous?.digest?.startsWith('section-v1:') ? previous : undefined
  // Preserve a newer text when the dated fallback differs, even if it
  // still contains the expected name. Never stamp a failed check as new.
  if (!current || (!official && before && before.digest !== current.digest)) {
    if (previous?.checkedAt)
      return {
        ...previous,
        status: 'stale',
        note: current
          ? 'The available copy differs from the last verified text. Showing the earlier check.'
          : 'Both sources were unavailable. Showing the previous check.',
      }
    return { url, title, checkedAt: null, status: 'unavailable', matches: [] }
  }
  const result = official
    ? copy
      ? official.digest === copy.digest
        ? 'match'
        : 'different'
      : 'official-only'
    : 'copy-only'
  const verification: Verification = { official: url, copy: section.copy, asOf: copy?.asOf, result }
  const checkedAt = new Date().toISOString()
  const terms = matchedTerms(current.body)
  const note =
    result === 'copy-only'
      ? 'Official source unavailable. Showing a dated library copy. Check for later amendments.'
      : result === 'different'
        ? 'The library copy differs from the official text. Matches use the official section.'
        : result === 'official-only'
          ? 'The official section loaded. The comparison copy could not be verified.'
          : undefined
  return {
    title,
    url: official ? url : section.copy,
    checkedAt,
    digest: current.digest,
    changedAt: before && before.digest !== current.digest ? checkedAt : before?.changedAt,
    matches: Object.keys(terms),
    terms,
    verification,
    status: result === 'copy-only' || result === 'different' ? 'partial' : 'ok',
    note,
  }
}

export async function checkSource(
  source: Source,
  previous?: Page,
  get = download,
  raw = rawIndex,
): Promise<Page> {
  if (source.section) return compareCopies(source, source.section, previous, get)
  const { kind, anchor, resolver } = source
  try {
    const read: Edition = resolver
      ? await resolveEdition(resolver, source, get, raw, lawText)
      : { title: source.title, url: source.url, body: await get(source.url) }
    const text = read.body
    if (previous?.edition && (!read.edition || read.edition < previous.edition))
      throw Error('The publisher returned an older edition')
    // Require expected section markers, not just an HTTP success or one name.
    const normalized = text.toLowerCase()
    if (
      text.length < 300 ||
      ![anchor, ...(source.requires ?? [])].every((term) => normalized.includes(term))
    )
      throw Error('Expected text absent')
    const terms = matchedTerms(text)
    const earlier = previous?.conditions
    const evidence = read.conditions
    if (earlier && evidence) {
      for (const field of ['fdaExport', 'latestSubmission', 'ecfr', 'usc', 'deaThrough'] as const)
        if (evidence[field] < earlier[field]) throw Error('Older federal evidence')
      // Compare like publications. Keep the most recent monthly observation
      // visible when the FDA database uses a different reporting calendar.
      const lastMonthly = earlier.directDatabase ? earlier.lastMonthly : earlier.reportDate
      if (evidence.directDatabase) {
        if (earlier.directDatabase && evidence.reportDate < earlier.reportDate)
          throw Error('Older FDA data files')
        if (lastMonthly && lastMonthly > evidence.reportDate) evidence.lastMonthly = lastMonthly
        if (
          (earlier.lsd.fda && !evidence.lsd.fda) ||
          (earlier.psilocybin.fda && !evidence.psilocybin.fda)
        )
          throw Error('Retaining prior FDA alert pending monthly confirmation')
      } else if (lastMonthly && evidence.reportDate < lastMonthly)
        throw Error('Older FDA monthly report')
    }
    const digest = documentDigest(text)
    const checkedAt = new Date().toISOString()
    // Older Virginia readings included a variable page footer. For the
    // one-time transition, preserve the last change date unless the actual
    // matched terms changed. Subsequent checks compare the entire section,
    // including legislative history, across both government formats.
    const migrating = (resolver === 'VA1' || resolver === 'VA3') && !previous?.resolver
    const changed = migrating
      ? JSON.stringify(previous?.terms) !== JSON.stringify(terms)
      : previous?.digest !== digest
    const changedAt = previous?.digest?.startsWith('v1:')
      ? changed
        ? checkedAt
        : previous.changedAt
      : undefined
    const note = read.note ?? source.note ?? notes[kind]
    return {
      title: read.title,
      url: read.url,
      resolver,
      edition: read.edition,
      related: read.related ?? source.related,
      citations: read.citations,
      conditions: read.conditions,
      retryable: read.retryable,
      digest,
      checkedAt,
      changedAt,
      matches: Object.keys(terms),
      terms,
      status: read.partial || notes[kind] ? 'partial' : 'ok',
      note,
    }
  } catch (error) {
    if (resolver)
      console.warn(
        'Could not verify',
        resolver,
        String((error as Error).message)
          .split('\n')[0]
          .slice(0, 130),
      )
    if (previous?.checkedAt && registered(source, previous))
      return { ...previous, resolver, status: 'stale' }
    return {
      title: source.title,
      url: source.url,
      resolver,
      checkedAt: null,
      status: 'unavailable',
      matches: [],
      note: notes[kind],
    }
  }
}

// A small number of publishers use year-specific URLs. Only try editions of
// registered URLs, never follow a URL supplied by a previous data snapshot.
export function registeredEditions(source: Source, year = new Date().getUTCFullYear()) {
  const editions = [source]
  if (source.annual) {
    const base = String(source.annual)
    for (let y = source.annual + 1; y <= year; y++) {
      editions.unshift({
        ...source,
        url: source.url.replace(base, String(y)),
        title: source.title.replace(base, String(y)),
      })
    }
  }
  return editions
}

// Keep agency guidance searchable and dated, separate from legal text.
// Never merge a guide's compound names or its freshness into the law.
export async function readGuide(source: Source, prior?: Page, get = download) {
  if (!source.guide) throw Error('Missing guidance registration')
  return checkSource({ ...source.guide, kind: 'guidance' }, prior, get)
}

export async function checkEdition(
  source: Source,
  history: Page[] = [],
  get = download,
  year = new Date().getUTCFullYear(),
) {
  const editions = registeredEditions(source, year)
  const before = history.find((p) => editions.some((s) => registered(s, p)))
  for (const edition of editions) {
    const result = await checkSource(edition, before, get)
    if (source.guide) {
      const guide = before?.guide ?? history.find((p) => p.url === source.guide?.url)
      result.guide = await readGuide(source, guide, get)
    }
    // If the newest previously verified edition is offline, preserve it
    // instead of silently reverting to an older legal text.
    if (result.checkedAt || edition === source) return result
  }
  throw Error('Missing registered edition')
}

export function summarize(sources: Page[]): State {
  const successes = sources.filter((p) => p.status === 'ok' || p.status === 'partial')
  const checkedAt =
    sources
      .map((p) => p.checkedAt)
      .filter(Boolean)
      .sort()
      .at(-1) ?? null
  const status =
    successes.length === 0
      ? checkedAt
        ? 'stale'
        : 'unavailable'
      : sources.every((p) => p.status === 'ok')
        ? 'ok'
        : 'partial'
  const note =
    successes.length && sources.every((p) => !p.matches.length)
      ? 'No direct name match. References to other schedules may apply. Check the linked texts.'
      : undefined
  return { sources, status, checkedAt, note }
}

async function main() {
  const codes = states.map((s) => s.code).filter((c) => c !== 'DC')
  if (codes.length !== 50 || !codes.every((code) => registry[code]?.length))
    throw Error('Incomplete law registry')
  let previous: Feed | undefined
  try {
    previous = JSON.parse(await readFile(file, 'utf8'))
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
  }
  const pages = new Map<string, Page>()
  const byHost = new Map<string, [string, Source][]>()
  for (const code of codes)
    for (const source of registry[code]) {
      const { hostname } = new URL(source.url)
      if (!byHost.has(hostname)) byHost.set(hostname, [])
      byHost.get(hostname)!.push([code, source])
    }
  // Limit concurrency and send only one request at a time to each host.
  // The four official URLs share one library for the second reading.
  let lastCopy: Promise<unknown> = Promise.resolve()
  function read(url: string) {
    if (new URL(url).hostname !== 'www.tocquevillelibrary.org') return download(url)
    const reading = lastCopy.then(() => download(url))
    lastCopy = reading.catch(() => undefined)
    return reading
  }
  const queue = [...byHost.values()].sort((a, b) => b.length - a.length)
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (queue.length) {
        for (const [code, source] of queue.shift()!) {
          const result = await checkEdition(source, previous?.states[code]?.sources, read)
          if (!result.checkedAt || result.status === 'stale')
            console.warn('Unable to refresh', code, source.title)
          if (source.section)
            console.log(
              code,
              source.section.number,
              result.status,
              result.verification?.result ?? 'no comparison',
              result.verification?.asOf ?? '',
            )
          pages.set(source.url, result)
        }
      }
    }),
  )
  const results: Feed['states'] = {}
  for (const code of codes) results[code] = summarize(registry[code].map((s) => pages.get(s.url)!))
  const refreshed = Object.values(results).filter(
    (s) => s.status === 'partial' || s.status === 'ok',
  ).length
  if (refreshed < 25) throw Error('Too few state law sources available. Retaining prior snapshot.')
  await writeFile(
    file,
    JSON.stringify({ checkedAt: new Date().toISOString(), states: results }, null, 2) + '\n',
  )
  const loaded = Array.from(pages.values()).filter(
    (r) => r.status === 'ok' || r.status === 'partial',
  ).length
  console.log(
    'Checked law sources for',
    refreshed,
    'states.',
    loaded,
    'of',
    pages.size,
    'documents read.',
  )
  if (loaded < pages.size && process.env.GITHUB_ACTIONS === 'true')
    console.warn('::warning::Some state documents could not be refreshed. Review source dates.')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
