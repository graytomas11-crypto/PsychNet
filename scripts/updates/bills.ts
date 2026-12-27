// Adapted from Govbot (Chi Hack Night), https://getgovbot.org/ · CC BY 4.0.
// Download only public exports and structured bill metadata. Never visit a
// URL supplied by a bill, run source code from the feed, or interpret law.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as pause } from 'node:timers/promises'
import { mkdtemp, readFile, writeFile, rm, rename, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import states from '../../data/states.json'

const file = 'public/updates/bills.json'
const source = 'https://getgovbot.org/dashboard/downloads/'
const catalogURL = 'https://raw.githubusercontent.com/chihacknight/govbot/main/catalog.json'
const codes = [...states.map((s) => s.code), 'US']
const DAY = 86400000
type Session = 'session' | 'archive' | 'history'
type Status = 'active' | 'enacted' | 'closed' | 'unknown'
type Item = {
  key: string
  id: string
  session: string
  title: string
  url: string
  textUrl?: string
  textOnly?: string[]
  compounds: string[]
  date: string
  action: string
  status: Status
}
type Region = {
  checkedAt: string | null
  sourceAt: string | null
  scanned: number
  latestAction: string
  status: 'ok' | 'partial' | 'unavailable' | 'stale'
  url: string
  session?: string
  note?: string
  items: Item[]
  pending?: string[]
  candidates?: number
}
export type BillFeed = { checkedAt: string; states: Record<string, Region>; retryAfter?: string }
type Feed = BillFeed

const manifestSchema = z.object({
  generated_at: z.string().datetime(),
  total_rows: z.number().int().positive(),
  columns: z.array(z.string()),
  all: z.object({
    file: z.literal('govbot-bills-all.csv.zip'),
    rows: z.number().int(),
    bytes: z.number().int().positive().max(90000000),
  }),
  jurisdictions: z.array(z.object({ jurisdiction: z.string(), rows: z.number().int().nonnegative() })),
})
const catalogSchema = z.object({
  jurisdictions: z.array(
    z.object({
      code: z.string(),
      repos: z.array(
        z.object({
          repo: z.string(),
          status: z.string(),
          sessions: z.union([z.string(), z.array(z.string())]),
        }),
      ),
    }),
  ),
})
const metadataSchema = z.object({
  identifier: z.string(),
  legislative_session: z.string(),
  title: z.string(),
  abstracts: z.array(z.object({ abstract: z.string() })).optional(),
  sources: z.array(z.object({ url: z.string() })).optional(),
  versions: z
    .array(
      z.object({
        links: z.array(z.object({ url: z.string() })),
        classification: z.string().optional(),
        note: z.string().optional(),
      }),
    )
    .optional(),
  actions: z
    .array(
      z.object({
        date: z.string(),
        description: z.string(),
        classification: z.array(z.string()).optional(),
      }),
    )
    .optional(),
})

type Catalog = z.infer<typeof catalogSchema>
type Row = {
  code: string
  session: string
  id: string
  title: string
  date: string
  action: string
  topics: string
  link: string
  fallback: string
}

const methoxy =
  /\b(?:5[- ]?(?:meo|methoxy)[- ]?(?:dmt|(?:n[, ]*n[- ]?)?dimethyltryptamine)|mebufotenin|gh[- ]?001)\b/gi
export function matchCompounds(s: string) {
  const normalized = s.normalize('NFKC').replace(/[‐‑‒–—−]/g, '-')
  const other = normalized.replace(methoxy, ' ')
  const hits: string[] = []
  if (/\b(?:psilocy[bv]\w*|psiloc[yi]ns?|magic mushrooms?)\b/i.test(s)) hits.push('psilocybin')
  if (/\b(?:mdma|methylenedioxy[- ]?methamphetamine|midomafetamine|ecstasy)\b/i.test(normalized))
    hits.push('mdma')
  if (/\b(?:LSD|lysergic acid diethylamide|lysergide)\b/i.test(normalized)) hits.push('lsd')
  if (/\b(?:ketamines?|ketalar)\b/i.test(normalized)) hits.push('ketamine')
  if (/\b(?:ibogaine|iboga)\b/i.test(s)) hits.push('ibogaine')
  if (/(?<!-)\b(?:dmt|(?:n[, ]*n[- ]?)?dimethyltryptamine)\b/i.test(other)) hits.push('dmt')
  if (/\b(?:mescaline|peyote)\b/i.test(s)) hits.push('mescaline')
  if (/\b(?:ayahuasca|yag[eé])\b/i.test(s)) hits.push('ayahuasca')
  if (other !== normalized) hits.push('5-meo-dmt')
  if (/\b(?:esketamine|spravato)\b/i.test(s)) hits.push('esketamine')
  return hits
}

function umbrella(txt: string, code: string) {
  return (
    /\b(?:psychedelics?|hallucinogen(?:s|ic)?|entheogen(?:s|ic)?)\b/i.test(txt) ||
    (code === 'CO' && /\bnatural medicine\b/i.test(txt))
  )
}
function iso(s: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().startsWith(s)
    ? s
    : ''
}
function clean(s: string) {
  return s.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim()
}
function clip(s: string, limit: number) {
  return s.length <= limit ? s : s.slice(0, limit - 1).trimEnd() + '…'
}
function compact(s: string) {
  return s.toUpperCase().replace(/\s+/g, '')
}
function stateCode(s: string) {
  return s === 'usa' ? 'US' : s.toUpperCase()
}
export function billStatus(
  date: string,
  action: string,
  sourceAt: string,
  session: Session,
  flags: string[] = [],
): Status {
  const age = (Date.parse(sourceAt) - Date.parse(iso(date))) / DAY
  if (!Number.isFinite(age) || age < 0) return 'unknown'
  if (
    /\b(?:vetoed by|veto sustained|failed passage|died|defeated|bill killed|indefinitely|inexpedient to legislate|upon adjournment|sine die|substituted by|accompanied a (?:study order|new draft))\b|^withdrawn\.?$/i.test(
      action,
    ) ||
    flags.includes('executive-veto')
  )
    return 'closed'
  if (
    !/\b(?:if|unless|not|unsigned|awaiting)\b/i.test(action) &&
    (flags.some((x) => ['executive-signature', 'became-law'].includes(x)) ||
      /\b(?:signed by (?:the )?(?:governor|president)|governor signed|approved by (?:the )?governor|became (?:public )?law|enacted into law|approved p\.l\.\s*\d+|chapter(?:ed)?\s+\d+[, ]+.*(?:acts|laws))\b|^signed\.?$/i.test(
        action,
      ))
  )
    return 'enacted'
  if (session === 'archive') return 'closed'
  if (
    session !== 'session' ||
    age > 365 ||
    flags.includes('failure') ||
    /\b(?:cancelled|canceled|drafter|draft request)\b/i.test(action)
  )
    return 'unknown'
  return /\b(?:introduc(?:ed|tion)|re-?referred|referred|referral|recommit(?:ted)?|committed to|reporting date extended|first read(?:ing)?|second read(?:ing)?|filed for introduction|prefiled|hearing scheduled|transmitted to (?:the )?governor)\b/i.test(
    action,
  )
    ? 'active'
    : 'unknown'
}

// Read RFC 4180 CSV including quoted titles containing line breaks.
export function fields(line: string): string[] | null {
  const cells: string[] = []
  let quoted = false,
    cell = ''
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = !quoted
    } else if (ch === ',' && !quoted) {
      cells.push(cell)
      cell = ''
    } else cell += ch
  }
  if (quoted) return null
  return [...cells, cell]
}
async function scan(zip: string, columns: string[]) {
  const groups = new Map(
    codes.map((code) => [
      code,
      { count: 0, latest: '', sessions: new Set<string>(), hits: [] as Row[], extra: [] as Row[] },
    ]),
  )
  const proc = spawn('unzip', ['-p', zip, 'govbot-bills-all.csv'], {
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  const done = once(proc, 'close')
  const lines = createInterface({ input: proc.stdout, crlfDelay: Infinity })
  let count = 0,
    bytes = 0,
    partial = '',
    head = false
  try {
    for await (const line of lines) {
      bytes += line.length
      if (bytes > 475000000 || line.length + partial.length > 1000000) throw Error('Oversized bill CSV')
      partial += line
      const row = fields(partial)
      if (!row) {
        partial += '\n'
        continue
      }
      partial = ''
      if (!head) {
        if (
          row.map((s) => s.trim()).join('|') !== columns.join('|') ||
          columns.join('|') !==
            'Jurisdiction|Jurisdiction name|Session|Bill|Title|Chamber|Last action date|Last action|Sponsors|Topics|Official link|Govbot link'
        )
          throw Error('Bill CSV schema changed')
        head = true
        continue
      }
      if (row.length !== columns.length) throw Error('Truncated CSV row')
      count++
      const [jur, , session, id, title, , date, action, , topics, link, fallback] = row
      const code = stateCode(jur),
        g = groups.get(code)
      if (!g) continue
      g.count++
      if (session) g.sessions.add(clean(session))
      if (date > g.latest && iso(date)) g.latest = date
      const text = title + ' ' + topics
      const direct = matchCompounds(text).length > 0 || umbrella(text, code)
      if (
        !direct &&
        !/\b(?:controlled (?:dangerous )?substances?|psychoactive substances?)\b/i.test(text)
      )
        continue
      const record = {
        code,
        session: clean(session),
        id: clean(id),
        title: clean(title),
        date: iso(date),
        action: clean(action),
        topics: clean(topics),
        link,
        fallback,
      }
      if (direct) g.hits.push(record)
      else g.extra.push(record)
    }
  } catch (e) {
    proc.kill()
    throw e
  } finally {
    lines.close()
  }
  const [exit] = await done
  if (exit !== 0 || partial || !head) throw Error('ZIP read failed')
  return { groups, count }
}

// A missing bulk input prevents validation of the entire release.
const catalogAPI = 'https://api.github.com/repos/chihacknight/govbot/contents/catalog.json?ref=main'
export async function readBulk(
  key: 'manifest' | 'archive' | 'catalog',
  get = download,
  wait: (ms: number) => Promise<void> = pause,
) {
  const url =
    key === 'catalog'
      ? catalogURL
      : source + (key === 'archive' ? 'govbot-bills-all.csv.zip' : 'manifest.json')
  const limit = key === 'catalog' ? 500000 : key === 'archive' ? 90000000 : 100000
  const alternate = key === 'catalog' ? catalogAPI : url + '?download=1'
  for (const [index, address] of [url, url, alternate].entries()) {
    if (index) await wait(index === 1 ? 2000 : 7000)
    try {
      return await get(address, limit)
    } catch (error) {
      const message =
        error instanceof Error && /^Source unavailable \d{3}$/.test(error.message)
          ? error.message
          : 'Download failed'
      console.warn('Legislative ' + key + ' attempt ' + (index + 1) + ': ' + message)
    }
  }
  throw Error('Unable to load legislative ' + key + ' after three attempts')
}
class Unavailable extends Error {
  constructor(
    readonly status: number,
    readonly retry: string | null,
  ) {
    super('Source unavailable ' + status)
  }
}
async function download(url: string, limit: number) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(limit > 10000000 ? 55000 : 15000),
    redirect: 'error',
    headers: {
      'User-Agent': 'PsychNet/2.0 (+https://github.com/graytomas11-crypto/PsychNet)',
      ...(url === catalogAPI ? { Accept: 'application/vnd.github.raw+json' } : {}),
    },
  })
  if (!response.ok || !response.body || Number(response.headers.get('Content-Length')) > limit) {
    await response.body?.cancel().catch(() => {})
    throw new Unavailable(response.status, response.headers.get('Retry-After'))
  }
  const chunks: Uint8Array[] = []
  let size = 0
  const reader = response.body.getReader()
  while (true) {
    const { value: chunk, done } = await reader.read()
    if (done) break
    size += chunk.byteLength
    if (size > limit) throw Error('Overlarge source')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size)
}
function official(raw?: string): string | undefined {
  if (!raw) return
  try {
    const u = new URL(raw)
    if (
      !['http:', 'https:'].includes(u.protocol) ||
      u.username ||
      u.password ||
      u.port ||
      !/\.(?:gov|state\.[a-z]{2}\.us|leg\.mt|legmt\.gov|legis\.la\.gov)$/.test(u.hostname) ||
      /wsdl|\.xml$|\/api\//i.test(raw)
    )
      return
    u.protocol = 'https:'
    return u.href
  } catch {
    return
  }
}
function catalogEntry(catalog: Catalog, row: Row) {
  const code = row.code === 'US' ? 'usa' : row.code.toLowerCase()
  const region = catalog.jurisdictions.find((s) => s.code === code)
  const target =
    region?.repos.find(
      (r) => r.status !== 'history' && Array.isArray(r.sessions) && r.sessions.includes(row.session),
    ) || region?.repos.find((r) => r.status === 'history')
  if (
    !target ||
    !/^govbot-(?:history|data|archive)\/[a-zA-Z0-9_-]+$/.test(target.repo) ||
    !['archive', 'session', 'history'].includes(target.status) ||
    !/^[\w ._-]{1,80}$/.test(row.session) ||
    !/^[-\w.]+$/.test(compact(row.id)) ||
    row.session.includes('..') ||
    row.id.includes('..')
  )
    return
  const url =
    'https://raw.githubusercontent.com/' +
    target.repo +
    '/HEAD/country:us/state:' +
    code +
    '/sessions/' +
    encodeURIComponent(row.session) +
    '/bills/' +
    compact(row.id) +
    '/metadata.json'
  return { url, session: target.status as Session }
}

// A link to a final or enrolled version is preferable to an introduced
// version. In particular, versions are not chronological in all states.
export function pickText(
  versions: NonNullable<z.infer<typeof metadataSchema>['versions']>,
  status: Status,
) {
  const rank = (note: string) =>
    /\b(?:signed act|chapter(?:ed)?|chap\d+|public act|act(?: \d+)?$|current version)|\/AP\*/i.test(note)
      ? 5
      : /\b(?:final|enrolled|adopted by both)\b/i.test(note)
        ? 4
        : /engrossed|revised|substitute|amended/i.test(note)
          ? 3
          : /introduc/i.test(note)
            ? 1
            : 2
  return versions
    .filter(
      (v) =>
        !/(amendment|fiscal note|committee report|summary)/i.test(
          (v.classification || '') + ' ' + (v.note || ''),
        ),
    )
    .map((v) => ({
      rank: rank(v.note || ''),
      url: v.links
        .map((l) => official(l.url))
        .filter(Boolean)
        .at(-1),
    }))
    .filter((v) => v.url && (status !== 'enacted' || v.rank >= 4))
    .sort((a, b) => a.rank - b.rank)
    .at(-1)?.url
}

// Govbot makes searchable text available for some live-session bills.
// Versions and extracts may be incomplete, so never infer legal effects.
export function textMatches(raw: string, row: Pick<Row, 'id' | 'code' | 'session'>) {
  const hits = new Set<string>()
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    const data = JSON.parse(line)
    if (
      data.status !== 'have' ||
      !['state_text', 'pdf_text'].includes(data.source) ||
      typeof data.text !== 'string' ||
      typeof data.bill !== 'string'
    )
      continue
    const [code, session, id] = data.bill.split('~')
    if (
      stateCode(code) !== row.code ||
      session !== row.session ||
      !id ||
      compact(id) !== compact(row.id)
    )
      continue
    for (const slug of matchCompounds(data.text)) hits.add(slug)
  }
  return [...hits]
}

export function endedSession(code: string, session: string, at: string) {
  // Govbot flags each open-session repository separately. As a further
  // check, suppress pending signals after an explicit session year range.
  const range = /^(20\d\d)[_-]?(20\d\d)$/.exec(session)
  if (range && Number(range[2]) < Number(at.slice(0, 4))) return true
  if (code === 'US' && /^\d{3}$/.test(session))
    return at.slice(0, 10) >= String(1789 + 2 * Number(session)) + '-01-03'
  return false
}

export function retryTime(header: string | null, now = Date.now()) {
  const target = header && /^\d+$/.test(header) ? now + Number(header) * 1000 : Date.parse(header || '')
  return Number.isFinite(target) && target > now && target < 8640000000000000 ? target : now + 60000
}

// Respect rate limits across workers and recovery runners. Log aggregate
// failure categories only, never response bodies or source-controlled strings.
function detailReader() {
  let until = 0
  const counts = new Map<string, number>()
  function record(reason: string) {
    counts.set(reason, (counts.get(reason) ?? 0) + 1)
  }
  async function read(url: string, limit: number) {
    if (until > Date.now()) throw Error('Backoff')
    try {
      return await download(url, limit)
    } catch (e) {
      if (e instanceof Unavailable && (e.status === 429 || e.retry))
        until = Math.max(until, retryTime(e.retry))
      throw e
    }
  }
  return { read, record, counts, until: () => until }
}
function keyFor(row: Pick<Row, 'code' | 'id' | 'session'>) {
  return [row.code, row.session, compact(row.id)].join(':')
}
async function parseItem(
  row: Row,
  catalog: Catalog,
  sourceAt: string,
  details: ReturnType<typeof detailReader>,
): Promise<{ item?: Item; verified: boolean }> {
  const { code, id, session } = row
  const entry = catalogEntry(catalog, row)
  let data: z.infer<typeof metadataSchema> | undefined
  if (entry) {
    try {
      const parsed = metadataSchema.parse(
        JSON.parse((await details.read(entry.url, 2000000)).toString()),
      )
      if (compact(parsed.identifier) === compact(id) && parsed.legislative_session === session)
        data = parsed
      else details.record('identity')
    } catch (e) {
      details.record(
        e instanceof Unavailable
          ? 'HTTP ' + e.status
          : e instanceof z.ZodError || e instanceof SyntaxError
            ? 'invalid record'
            : e instanceof Error && e.message === 'Backoff'
              ? 'backoff'
              : 'network',
      )
    }
  } else details.record('catalog')
  const title = clean(data?.title || row.title)
  const match = title + ' ' + row.topics + ' ' + (data?.abstracts || []).map((x) => x.abstract).join(' ')
  const compounds = matchCompounds(match)
  if (!compounds.length && !umbrella(match, code)) return { verified: !!data }
  const actions = (data?.actions || []).filter((x) => x.date === row.date)
  const flags = actions.flatMap((a) => a.classification || [])
  const status = billStatus(
    row.date,
    row.action,
    sourceAt,
    endedSession(code, session, sourceAt) ? 'archive' : entry?.session || 'history',
    flags,
  )
  const textOnly: string[] = []
  if (entry?.session === 'session') {
    try {
      const body = await details.read(entry.url.replace(/metadata\.json$/, 'substance.jsonl'), 4000000)
      for (const slug of textMatches(body.toString(), row))
        if (!compounds.includes(slug)) textOnly.push(slug)
    } catch {
      /* Older and PDF-only exports may have no extract. */
    }
  }
  const url =
    official(row.link) ||
    data?.sources?.map((s) => official(s.url)).find(Boolean) ||
    (/^https:\/\/explorebills\.getgovbot\.org\/#bill=/.test(row.fallback) ? row.fallback : '')
  if (!title || !url || !session || !id) throw Error('Missing bill identity')
  const key = keyFor(row)
  // This measure's original title survived the strike-everything amendment.
  const amended = key === 'AZ:57th-1st-regular:SB1555'
  const textUrl = amended
    ? 'https://www.azleg.gov/legtext/57leg/1r/laws/0231.htm'
    : key === 'NJ:221:S2283'
      ? 'https://pub.njleg.gov/bills/2024/PL25/296_.PDF'
      : pickText(data?.versions || [], status)
  const item: Item = {
    key,
    id,
    session,
    title: amended
      ? 'Approved medication, rescheduling and controlled substances (amended title)'
      : key === 'NJ:221:S2283'
        ? 'Pilot program for psilocybin research and appropriation (Chapter 296)'
        : clip(title, 410),
    url,
    ...(textUrl ? { textUrl } : {}),
    ...(textOnly.length ? { textOnly } : {}),
    compounds: [...compounds, ...textOnly],
    date: row.date,
    action: clip(row.action, 340),
    status,
  }
  return { item, verified: !!data }
}

const dashboard = 'https://getgovbot.org/download/'
export function unavailable(previous?: Region): Region {
  return previous?.checkedAt
    ? {
        ...previous,
        status: 'stale',
        note: 'The latest import failed validation. Showing the last successful check.',
      }
    : {
        checkedAt: null,
        sourceAt: null,
        latestAction: '',
        scanned: 0,
        status: 'unavailable',
        url: dashboard,
        note: 'The source was unavailable or incomplete.',
        items: [],
      }
}
export function retainLaws(current: Item[], previous: Item[] = []) {
  const map = new Map(current.map((b) => [b.key, b]))
  for (const b of previous) if (b.status === 'enacted' && !map.has(b.key)) map.set(b.key, b)
  return [...map.values()].sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key))
}
function pending(region?: Region) {
  return !region?.checkedAt || region.status !== 'ok' || !!region.pending?.length
}
export function pendingBills(feed: Feed) {
  return codes.filter((code) => pending(feed.states[code])).length
}

// A retry never constructs a URL from stored identifiers. Derive the queue
// from the freshly validated public CSV. Reuse successes only for that release.
export function recoveryRows<T extends Pick<Row, 'code' | 'session' | 'id'>>(
  rows: T[],
  old: Region | undefined,
  sourceAt: string,
  scanned: number,
) {
  const ids = new Set(old?.pending)
  if (
    old?.status === 'partial' &&
    ids.size &&
    ids.size === old.pending?.length &&
    old.sourceAt === sourceAt &&
    old.scanned === scanned &&
    old.candidates === rows.length
  ) {
    const remaining = rows.filter((row) => ids.has(keyFor(row)))
    if (remaining.length === ids.size && new Set(remaining.map(keyFor)).size === ids.size)
      return { queue: remaining, items: old.items.filter((item) => !ids.has(item.key)) }
  }
  return { queue: rows, items: [] as Item[] }
}

async function refresh(checkedAt: string, previous: Feed | undefined, dir: string, retry = false) {
  const manifest = manifestSchema.parse(JSON.parse((await readBulk('manifest')).toString()))
  const sourceAt = manifest.generated_at
  const age = Date.parse(checkedAt) - Date.parse(sourceAt)
  if (age < -DAY || manifest.total_rows !== manifest.all.rows) throw Error('Invalid Govbot release')
  const zip = resolve(dir, 'bills.zip')
  const buf = await readBulk('archive')
  if (buf.length !== manifest.all.bytes) throw Error('ZIP changed during download')
  await writeFile(zip, buf)
  const { groups, count } = await scan(zip, manifest.columns)
  if (count !== manifest.total_rows) throw Error('Incomplete Govbot export')
  const catalog = catalogSchema.parse(JSON.parse((await readBulk('catalog')).toString()))
  const output: Feed = { checkedAt, states: {} }
  const queue: Row[] = []
  for (const code of codes) {
    const g = groups.get(code)!
    const old = previous?.states[code]
    if (retry && old && !pending(old)) {
      output.states[code] = old
      continue
    }
    const expected = manifest.jurisdictions.find((j) => stateCode(j.jurisdiction) === code)?.rows
    if (
      !g.count ||
      g.count !== expected ||
      (old?.sourceAt && Date.parse(old.sourceAt) > Date.parse(sourceAt)) ||
      !g.sessions.size
    ) {
      output.states[code] = unavailable(old)
      continue
    }
    const rows = [...g.hits, ...g.extra]
    const planned = recoveryRows(rows, retry ? old : undefined, sourceAt, g.count)
    output.states[code] = {
      checkedAt,
      status: age > 2 * DAY ? 'stale' : 'ok',
      sourceAt,
      url: dashboard,
      session: [...g.sessions].sort().join(', '),
      latestAction: g.latest,
      scanned: g.count,
      items: planned.items,
      candidates: rows.length,
    }
    queue.push(...planned.queue)
  }
  // Limit requests even when upstream exports grow unexpectedly.
  if (queue.length > 3000) throw Error('Unexpected candidate volume')
  console.log(
    'Read',
    count,
    'rows, checking',
    queue.length,
    'bill records across',
    codes.length,
    'legislatures',
  )
  let next = 0,
    verified = 0
  const details = detailReader()
  const deadline = Date.now() + 5 * 60000
  async function worker() {
    while (next < queue.length) {
      if (Date.now() > deadline) throw Error('Govbot details timed out')
      const row = queue[next++]
      const region = output.states[row.code]
      if (details.until() <= Date.now()) await pause(150)
      const { item, verified: ok } = await parseItem(row, catalog, sourceAt, details)
      if (ok) verified++
      else {
        region.pending ??= []
        region.pending.push(keyFor(row))
        // Preserve a previous metadata-only hit when its date and action
        // are unchanged. Use current evidence to label its procedural status.
        const old = previous?.states[row.code]?.items.find(
          (b) =>
            b.session === row.session &&
            compact(b.id) === compact(row.id) &&
            b.date === row.date &&
            b.action === row.action,
        )
        if (old) {
          const status =
            item?.status ||
            billStatus(
              row.date,
              row.action,
              sourceAt,
              endedSession(row.code, row.session, sourceAt)
                ? 'archive'
                : catalogEntry(catalog, row)?.session || 'history',
            )
          region.items.push({
            ...old,
            status: status === 'unknown' && old.status === 'enacted' ? 'enacted' : status,
          })
          continue
        }
      }
      if (item) region.items.push(item)
    }
  }
  const results = await Promise.allSettled(Array.from({ length: retry ? 3 : 4 }, worker))
  if (results.some((r) => r.status === 'rejected')) throw Error('Govbot supplemental processing failed')
  for (const code of codes) {
    const r = output.states[code]
    if (r.checkedAt !== checkedAt) continue
    if (r.pending?.length) {
      r.pending.sort()
      if (r.status === 'ok') r.status = 'partial'
      r.note =
        'All exported titles and topics scanned. Supplemental details unavailable for ' +
        r.pending.length +
        ' candidate(s). Unchanged records may retain earlier details.'
    }
    r.items = retainLaws(r.items, previous?.states[code]?.items)
  }
  if (details.until() > Date.now()) output.retryAfter = new Date(details.until()).toISOString()
  if (details.counts.size)
    console.warn('Incomplete supplemental records:', Object.fromEntries(details.counts))
  console.log('Retrieved supplemental details for', verified, 'of', queue.length, 'records.')
  return output
}

// Replace only validated improvements. A second outage must never erase
// a success, move an edition backward or substitute a fresh timestamp.
export function mergeBills(previous: Feed, attempt: Feed) {
  if (!(Date.parse(attempt.checkedAt) > Date.parse(previous.checkedAt))) return 0
  let recovered = 0
  for (const code of codes) {
    const old = previous.states[code]
    const next = attempt.states[code]
    if (
      !pending(old) ||
      !next?.checkedAt ||
      next.checkedAt !== attempt.checkedAt ||
      !next.sourceAt ||
      !next.scanned ||
      (old?.sourceAt && Date.parse(next.sourceAt) < Date.parse(old.sourceAt)) ||
      (old?.checkedAt && Date.parse(next.checkedAt) <= Date.parse(old.checkedAt))
    )
      continue
    const fewer =
      next.status === 'partial' &&
      old?.status === 'partial' &&
      old.sourceAt === next.sourceAt &&
      old.scanned === next.scanned &&
      old.candidates === next.candidates &&
      !!next.pending?.length &&
      !!old.pending?.length &&
      next.pending.length < old.pending.length &&
      next.pending.every((key) => old.pending!.includes(key))
    if (pending(next) && !fewer) continue
    previous.states[code] = next
    recovered++
  }
  if (recovered) {
    previous.checkedAt = attempt.checkedAt
    previous.retryAfter = attempt.retryAfter
  }
  return recovered
}
export async function retryBills(inspect: boolean) {
  const previous: Feed = JSON.parse(await readFile(file, 'utf8'))
  const count = pendingBills(previous)
  let recovered = 0
  if (!inspect && count) {
    const delay = Date.parse(previous.retryAfter || '') - Date.now()
    if (delay > 90000) return { count, recovered, remaining: count }
    if (delay > 0) await pause(delay)
    const dir = await mkdtemp(resolve(tmpdir(), 'psychnet-bills-retry-'))
    try {
      const next = await refresh(new Date().toISOString(), previous, dir, true)
      recovered = mergeBills(previous, next)
      if (recovered) {
        await writeFile(file + '.tmp', JSON.stringify(previous) + '\n')
        await rename(file + '.tmp', file)
      }
    } catch {
      // Keep other successful recoveries independent of this source.
      console.warn('Legislative recovery failed. Preserving the previous checks.')
      recovered = 0
      return { count, recovered, remaining: count }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
  return { count, recovered, remaining: pendingBills(previous) }
}

async function main() {
  let previous: Feed | undefined
  try {
    previous = JSON.parse(await readFile(file, 'utf8'))
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
  }
  const dir = await mkdtemp(resolve(tmpdir(), 'psychnet-bills-'))
  const checkedAt = new Date().toISOString()
  let output: Feed
  try {
    output = await refresh(checkedAt, previous, dir)
    if (!Object.values(output.states).some((s) => s.items.length)) throw Error('No bill matches')
  } catch (e) {
    if (!previous) throw e
    console.warn('Retaining prior legislative records.', String(e).slice(0, 500))
    if (process.env.GITHUB_ACTIONS === 'true')
      console.warn('::warning::Legislative export unavailable. Check the previous source dates.')
    output = {
      checkedAt,
      states: Object.fromEntries(codes.map((code) => [code, unavailable(previous.states[code])])),
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
  await mkdir('public/updates', { recursive: true })
  await writeFile(file + '.tmp', JSON.stringify(output) + '\n')
  await rename(file + '.tmp', file)
  const collection = Object.values(output.states)
  console.log(
    'Legislation:',
    collection.filter((s) => s.checkedAt === checkedAt).length,
    'legislatures checked,',
    collection.flatMap((s) => s.items).length,
    'records.',
  )
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(String(e).slice(0, 1500))
    process.exitCode = 1
  })
