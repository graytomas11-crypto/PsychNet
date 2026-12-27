import { feeds, outdated, slugs, statusText, type Check, type Feed, type Snapshot } from './updates'
import compounds from '@/data/compounds.json'
import states from '@/data/states.json'

export const feedNames = {
  research: 'Research',
  laws: 'State law',
  federal: 'Federal schedules',
  bills: 'Legislation',
}
const labels = new Map(compounds.map((c) => [c.slug, c.name]))
const areas = new Map(states.map((s) => [s.code, s.name]))
areas.set('US', 'U.S. Congress')

export function needsReview(check: Check, now: number, guide = false) {
  // Agency guidance is always marked partial, even when the read succeeded.
  return (
    outdated(check.checkedAt, now) || (check.status !== 'ok' && !(guide && check.status === 'partial'))
  )
}

export function sourceIssues(data: Snapshot, now = Date.now()): Feed[] {
  const problems = new Set<Feed>()
  const failed = (item: Check) => needsReview(item, now)
  for (const name of feeds) if (outdated(data[name].checkedAt, now)) problems.add(name)
  if (failed(data.federal)) problems.add('federal')
  if (
    failed(data.research.audit) ||
    data.research.audit.checked !== data.research.audit.total ||
    Object.values(data.research.compounds).some(failed)
  )
    problems.add('research')
  if (Object.values(data.bills.states).some(failed)) problems.add('bills')
  for (const state of Object.values(data.laws.states))
    if (
      state.sources.some((s) => failed(s) || s.retryable || (s.guide && needsReview(s.guide, now, true)))
    )
      problems.add('laws')
  return [...problems]
}

// Do not let an older collection displace a newer one just because another
// collection has the most recent timestamp in the whole file.
export function movesBackward(incoming: Snapshot, saved: Snapshot) {
  return (
    incoming.federal.asOf < saved.federal.asOf ||
    feeds.some((key) => Date.parse(incoming[key].checkedAt!) < Date.parse(saved[key].checkedAt!))
  )
}

type Row = {
  feed: Feed
  kind: string
  area: string
  label: string
  checkedAt: string | null
  status: string
  url: string
  review: boolean
}
export function sourceRows(data: Snapshot, now = Date.now()) {
  const rows: Row[] = []
  function add(
    feed: Feed,
    kind: string,
    area: string,
    label: string,
    check: Check,
    url: string,
    retryable = false,
  ) {
    const guide = kind === 'Agency guide'
    const review = retryable || needsReview(check, now, guide)
    const status = !review
      ? 'Checked'
      : retryable && check.status === 'ok'
        ? 'Pending retry'
        : statusText(check, now)
    rows.push({ feed, kind, area, label, checkedAt: check.checkedAt, status, url, review })
  }
  for (const slug of slugs) {
    const item = data.research.compounds[slug]
    add('research', 'Literature search', 'International', labels.get(slug)!, item, item.url)
  }
  add(
    'research',
    'Publication notices',
    'International',
    'Reviewed papers',
    data.research.audit,
    'https://europepmc.org/',
    data.research.audit.checked !== data.research.audit.total,
  )
  for (const [code, state] of Object.entries(data.laws.states)) {
    for (const doc of state.sources) {
      const area = areas.get(code) ?? code
      add('laws', 'Legal document', area, doc.title, doc, doc.url, doc.retryable)
      if (doc.guide) add('laws', 'Agency guide', area, doc.guide.title, doc.guide, doc.guide.url)
    }
  }
  for (const slug of slugs) {
    const item = data.federal.compounds[slug]
    add(
      'federal',
      'Schedule entry',
      'United States',
      labels.get(slug)!,
      item ? data.federal : { status: 'unavailable', checkedAt: null },
      item?.url ?? '',
    )
  }
  for (const [code, region] of Object.entries(data.bills.states)) {
    add(
      'bills',
      'Legislature',
      areas.get(code) ?? code,
      region.session || 'Bill index',
      region,
      region.url,
    )
  }
  return rows
}
function csvField(value: string) {
  const text = value.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ').trim()
  // Keep titles or session labels from being interpreted as spreadsheet formulas.
  return '"' + (/^[=+@-]/.test(text.normalize('NFKC')) ? "'" : '') + text.replaceAll('"', '""') + '"'
}
export function sourceCSV(rows: Row[], daily: boolean) {
  const lines = [
    ['Feed', 'Record type', 'Scope', 'Source', 'Last check (UTC)', 'Status', 'URL', 'Edition'],
  ]
  for (const r of rows)
    lines.push([
      feedNames[r.feed],
      r.kind,
      r.area,
      r.label,
      r.checkedAt ? new Date(r.checkedAt).toISOString() : '',
      r.status,
      r.url,
      daily ? 'Daily feed' : 'Saved snapshot',
    ])
  return lines.map((values) => values.map(csvField).join(',')).join('\r\n') + '\r\n'
}
