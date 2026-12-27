'use client'
import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowUpRight, BookOpen, FileText, Scale, RefreshCw, Activity } from 'lucide-react'
import compounds from '@/data/compounds.json'
import states from '@/data/states.json'
import { currentData, useCurrent } from '@/lib/current'
import {
  allStates,
  slugs,
  type Check,
  type Snapshot,
  type BillItem,
  statusText,
  outdated,
  newest,
  isWithdrawn,
} from '@/lib/updates'
import { livePages } from '@/lib/hosting'
import { SourceHealth } from './SourceHealth'

const tabs = ['research', 'laws', 'bills'] as const
type Tab = (typeof tabs)[number]
const titles = { research: 'Research', laws: 'Laws', bills: 'Legislation' }
const options = compounds.map(({ name, slug }) => ({ name, slug }))
const nameOf = (slug: string) => options.find((x) => x.slug === slug)?.name ?? 'All compounds'
const stateName = (code: string) =>
  states.find((s) => s.code === code)?.name ?? (code === 'US' ? 'U.S. Congress' : 'All states')
const isoDay = (time?: string | null) => (time ? time.slice(0, 10) : 'No date')
const statuses = {
  active: 'Potentially active',
  enacted: 'Enacted',
  closed: 'Closed',
  unknown: 'Status unconfirmed',
}
type Filter = keyof typeof statuses | 'all'

function ext(url: string, text: ReactNode) {
  return (
    <a className="source-link" href={url} target="_blank" rel="noreferrer">
      {text}
      <ArrowUpRight aria-hidden size={15} />
    </a>
  )
}
function stamp(row: Check) {
  return (
    <span className="stamp">
      {statusText(row)}
      {row.checkedAt ? ' · ' + isoDay(row.checkedAt) : ''}
    </span>
  )
}
function Freshness({ compact = false }: { compact?: boolean }) {
  const { data, busy, origin } = useCurrent()
  const last = data ? newest(data) : ''
  return (
    <div className="feed-sync" aria-live="polite">
      <Activity size={16} aria-hidden />
      <span>
        {!data
          ? busy || origin === 'loading'
            ? 'Loading sources…'
            : 'Sources unavailable'
          : origin === 'daily'
            ? outdated(last)
              ? 'Daily check overdue'
              : 'Daily feed'
            : origin === 'bundled' && !livePages
              ? 'Edition snapshot'
              : 'Saved snapshot · live check unavailable'}
        {last && (
          <>
            {' '}
            ·{' '}
            <time dateTime={last}>
              {isoDay(last)} {last.slice(11, 16)} UTC
            </time>
          </>
        )}
      </span>
      {!compact && (
        <button type="button" onClick={() => void currentData(true)} disabled={busy}>
          <RefreshCw size={14} aria-hidden className={busy ? 'animate-spin' : ''} />
          Refresh
        </button>
      )}
    </div>
  )
}
function moreLink(tab: Tab, slug = '', code = '') {
  const params = new URLSearchParams({ view: tab })
  if (slug) params.set('compound', slug)
  if (code) params.set('state', code)
  return '/updates/?' + params.toString()
}

export function PublicationNotices({ ids }: { ids: string[] }) {
  const { data } = useCurrent()
  const notices = data?.research.audit.notices.filter((n) => ids.includes(n.id)) ?? []
  if (!notices.length) return null
  return (
    <div className="feed-notice">
      <strong>Publication notices</strong>
      {notices.map((n) => (
        <div key={n.id + n.url}>
          {ext(n.url, n.type + ' · PMID ' + n.id)}
          {isWithdrawn(n.type) && ' · Do not rely on this finding.'}
        </div>
      ))}
    </div>
  )
}
function Papers({ data, slug, limit }: { data: Snapshot; slug: string; limit: number }) {
  const groups = Object.entries(data.research.compounds).filter(([s]) => !slug || slug === s)
  const papers = new Map<
    string,
    { paper: Snapshot['research']['compounds'][string]['items'][number]; tags: string[] }
  >()
  for (const [key, group] of groups)
    for (const paper of group.items) {
      if (data.research.audit.notices.some((x) => x.id === paper.id && isWithdrawn(x.type))) continue
      if (!papers.has(paper.id)) papers.set(paper.id, { paper, tags: [] })
      papers.get(paper.id)!.tags.push(key)
    }
  const found = Array.from(papers.values()).sort((a, b) => b.paper.date.localeCompare(a.paper.date))
  const issues = groups.filter(([, r]) => r.status !== 'ok' || outdated(r.checkedAt))
  return (
    <>
      <div className="meta-row">
        <span>
          {found.length} recent {found.length === 1 ? 'record' : 'records'} · PubMed via Europe PMC
        </span>
        {slug && stamp(groups[0][1])}
      </div>
      {issues.length > 0 && (
        <div className="feed-notice">
          {issues.map(([key, group]) => (
            <div key={key}>
              {nameOf(key)} · {stamp(group)}
            </div>
          ))}
        </div>
      )}
      <ol className="feed-results">
        {found.slice(0, limit).map(({ paper: p, tags }) => (
          <li key={p.id}>
            <div className="feed-date">
              {p.date}
              <div>{p.kind}</div>
            </div>
            <div>
              <div className="feed-tags">{tags.map(nameOf).join(' · ')}</div>
              <h3>{ext(p.url, p.title)}</h3>
              <div className="feed-note">
                {p.journal} · PMID {p.id}
              </div>
            </div>
          </li>
        ))}
      </ol>
      {found.length === 0 && <p>No matching records in this download. Check the index directly.</p>}
      {slug && ext(groups[0][1].url, 'Search Europe PMC')}
    </>
  )
}

function Federal({ data, slug }: { data: Snapshot; slug: string }) {
  const f = data.federal
  return (
    <div
      className="fed-block"
      data-source={f.source ?? 'ecfr'}
      data-checked={f.checkedAt}
      data-status={f.status}
    >
      <div className="meta-row">
        <h3>Federal schedules</h3>
        {stamp(f)}
      </div>
      <div className="feed-note">
        {f.source === 'govinfo' ? (
          <>
            21 CFR Part 1308 ·{' '}
            {ext(
              'https://www.govinfo.gov/bulkdata/ECFR/title-21/ECFR-title21.xml',
              'GovInfo backup (XML)',
            )}
            . Latest Title 21 amendment dated {f.asOf}.{' '}
            {f.volumeAmended !== f.asOf && <>DEA volume amended {f.volumeAmended}. </>}
          </>
        ) : (
          <>
            21 CFR Part 1308 through {f.asOf}.{' '}
            {f.source === 'ecfr-title'
              ? ext(
                  'https://www.ecfr.gov/api/versioner/v1/full/' + f.asOf + '/title-21.xml',
                  'Full eCFR backup (XML)',
                )
              : ext('https://www.ecfr.gov/current/title-21/chapter-II/part-1308', 'eCFR')}
          </>
        )}{' '}
        {f.deaCompared && (
          <>
            Eight drug codes matched the{' '}
            {ext(
              'https://www.deadiversion.usdoj.gov/schedules/orangebook/d_cs_drugcode.pdf',
              'DEA list (PDF)',
            )}{' '}
            dated {f.deaCompared}.{' '}
          </>
        )}
        A federal listing is separate from the state rules below.
        {f.status === 'stale' && (
          <p>Showing the last verified schedules. PsychNet will retry automatically.</p>
        )}
      </div>
      <ul>
        {(slug ? [slug] : slugs).map((s) => {
          const entry = f.compounds[s]
          return (
            <li key={s}>
              <strong>{nameOf(s)}</strong>{' '}
              {entry ? (
                <>
                  {ext(entry.url, entry.term + ' · Schedule ' + entry.schedule)}
                  {entry.relation && <div className="feed-note">{entry.relation}</div>}
                </>
              ) : (
                ext(
                  'https://www.ecfr.gov/current/title-21/chapter-II/part-1308',
                  'Listing unverified · Check eCFR',
                )
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
const selections = {
  all: 'All documents',
  direct: 'Direct name matches',
  changes: 'Detected edits',
  limited: 'Partial or older checks',
}
type Selection = keyof typeof selections
type LawSource = Snapshot['laws']['states'][string]['sources'][number]

function LawCoverage({ data }: { data: Snapshot }) {
  // A secondary copy and the official section count as one monitored document.
  const documents = new Map<string, LawSource>()
  for (const code of allStates)
    for (const source of data.laws.states[code].sources)
      documents.set(source.verification?.official ?? source.url, source)
  const readable = [...documents.values()].filter(
    (r) => (r.status === 'ok' || r.status === 'partial') && !outdated(r.checkedAt),
  )
  const guides = [...documents.values()].flatMap((d) => (d.guide ? [d.guide] : []))
  const fresh = guides.filter((g) => !outdated(g.checkedAt) && ['ok', 'partial'].includes(g.status))
  const partial = readable.filter((r) => r.status === 'partial').length
  return (
    <>
      {readable.length} of {documents.size} monitored documents readable nationwide in the past 48 hours
      {partial > 0 && ` · ${partial} partial ${partial === 1 ? 'check' : 'checks'}`}. Check source dates
      and effective dates separately.
      {guides.length > 0 &&
        ' Agency guides checked separately · ' + fresh.length + ' of ' + guides.length + '.'}
    </>
  )
}

function Guidance({ guide, slug }: { guide: NonNullable<LawSource['guide']>; slug: string }) {
  const names = guide.matches.filter((s) => !slug || slug === s).map(nameOf)
  const fresh = !outdated(guide.checkedAt) && ['ok', 'partial'].includes(guide.status)
  return (
    <div className="feed-note guide-source">
      <strong>Agency guidance only</strong> · {ext(guide.url, guide.title)}
      <div>
        {fresh ? 'Guide read · ' + isoDay(guide.checkedAt) : stamp(guide)}
        {guide.changedAt ? ' · Edit detected ' + isoDay(guide.changedAt) : ''}
      </div>
      {names.length > 0 && <div>Named in guidance · {names.join(', ')}</div>}
    </div>
  )
}

function ReviewEvidence({ source }: { source: LawSource }) {
  const evidence = source.conditions
  const links = source.citations
  if (!links?.length) return null
  const current =
    source.status !== 'stale' && source.status !== 'unavailable' && !outdated(source.checkedAt)
  const triggers = [
    ['lsd', '§ 2 · Lysergide tartrate', '§ 8(a)'],
    ['psilocybin', '§ 3 · Crystalline polymorph psilocybin', '§ 8(b)'],
  ] as const
  return (
    <div className="law-evidence">
      {evidence && (
        <>
          <div className="condition-checks">
            {triggers.map(([key, name, section]) => {
              const result = evidence[key]
              const review = result.fda || result.dea || result.schedule
              return (
                <section key={key} className="condition" aria-label={name}>
                  <h4>{name}</h4>
                  <p>
                    {section} ·{' '}
                    {!current
                      ? 'Last known check'
                      : review
                        ? 'Possible match needs review'
                        : 'No effective date verified'}
                  </p>
                  <dl>
                    <dt>FDA</dt>
                    <dd>{result.fda ? 'Candidate name found' : 'No candidate name found'}</dd>
                    <dt>DEA</dt>
                    <dd>{result.dea ? 'Possible matching rule' : 'No matching rule found'}</dd>
                    <dt>Schedules</dt>
                    <dd>{result.schedule ? 'Listing needs review' : 'Parent substance only'}</dd>
                  </dl>
                </section>
              )
            })}
          </div>
          <div className="feed-note">
            A parent listing or a pending application cannot establish that a product qualifies. The
            screen can miss names and recent actions.
          </div>
        </>
      )}
      <details className="law-records">
        <summary>
          {current ? 'Sources and scope' : 'Previous sources and scope'} · {links.length} records
        </summary>
        {evidence && (
          <div className="feed-note">
            <p>
              Drugs@FDA export dated {evidence.fdaExport} · {evidence.products.toLocaleString('en-US')}{' '}
              product rows in {evidence.applications.toLocaleString('en-US')} applications.{' '}
              {evidence.withoutProducts} applications had no product rows. Latest submission status dated{' '}
              {evidence.latestSubmission}.{' '}
              {evidence.directDatabase ? (
                <>
                  Monthly viewer unavailable. The FDA product and submission files were checked instead.
                  Latest approval entry dated {evidence.reportDate}.
                  {evidence.lastMonthly
                    ? ' The last successful monthly reading included entries through ' +
                      evidence.lastMonthly +
                      '.'
                    : ''}
                </>
              ) : (
                <>Latest monthly report entry dated {evidence.reportDate}.</>
              )}
            </p>
            <p>
              Federal Register · {evidence.deaRules} DEA rules from 2026-01-01 through{' '}
              {evidence.deaThrough}.{' '}
              {evidence.scheduleSource === 'govinfo'
                ? 'GovInfo Title 21 amendment dated'
                : 'Federal schedules through'}{' '}
              {evidence.ecfr}. U.S. Code through {evidence.usc}
              {evidence.exception ? ' excluding ' + evidence.exception : ''}.
            </p>
          </div>
        )}
        <div className="law-references">
          {links.map((record) => (
            <div key={record.url}>{ext(record.url, record.title)}</div>
          ))}
        </div>
      </details>
    </div>
  )
}

function SectionComparison({ source }: { source: LawSource }) {
  const v = source.verification
  if (!v) return null
  const copy = 'Tocqueville copy' + (v.asOf ? ' · ' + v.asOf : '')
  return (
    <div className="feed-note">
      {v.result === 'match' && source.status === 'ok' && !outdated(source.checkedAt) && (
        <>
          <strong>Section text matched</strong> ·{' '}
        </>
      )}
      {source.url === v.copy ? (
        <>
          {copy} · {ext(v.official, 'Official text')}
        </>
      ) : (
        ext(v.copy, copy)
      )}
    </div>
  )
}

function Laws({
  data,
  code,
  slug,
  selection = 'all',
}: {
  data: Snapshot
  code: string
  slug: string
  selection?: Selection
}) {
  const keep = (r: LawSource) => {
    if (selection === 'changes') return Boolean(r.changedAt || r.guide?.changedAt)
    if (selection === 'limited')
      return (
        r.status !== 'ok' ||
        outdated(r.checkedAt) ||
        Boolean(
          r.guide && (outdated(r.guide.checkedAt) || ['unavailable', 'stale'].includes(r.guide.status)),
        )
      )
    return (
      selection === 'all' || [...r.matches, ...(r.guide?.matches ?? [])].some((s) => !slug || s === slug)
    )
  }
  const keys = code ? [code] : allStates
  const rows = keys.filter((k) => data.laws.states[k]?.sources.some(keep))
  return (
    <>
      <Federal slug={slug} data={data} />
      <div className="meta-row">
        <h3>State sources</h3>
        <span>
          {rows.length} {rows.length === 1 ? 'jurisdiction' : 'jurisdictions'}
        </span>
      </div>
      <p className="feed-note">
        <LawCoverage data={data} />
      </p>
      <p className="feed-note">
        A name match or its absence cannot establish legality. Isomers, ingredients, exceptions and local
        rules can matter. The edits filter shows all changes detected since tracking began, including
        cosmetic edits and changes to documents without a name match.
      </p>
      {!rows.length && (
        <p>No state documents match this filter. Choose all documents to review the sources.</p>
      )}
      <ol className="feed-results law-results">
        {rows.map((k) => {
          const state = data.laws.states[k]
          return (
            <li key={k}>
              <div>
                <strong>{stateName(k)}</strong>
                <div>{stamp(state)}</div>
              </div>
              <div>
                {state.sources.filter(keep).map((r, index) => {
                  const matched = r.matches.filter((s) => !slug || slug === s)
                  return (
                    <div
                      key={r.resolver ?? index}
                      className="law-source"
                      data-verification={r.verification?.result}
                      data-monitor={r.resolver}
                    >
                      <h3>{ext(r.url, r.title)}</h3>
                      <div className="feed-note">
                        {stamp(r)}
                        {r.changedAt ? ' · Document change detected ' + isoDay(r.changedAt) : ''}
                      </div>
                      <SectionComparison source={r} />
                      {r.note && <div className="feed-note">{r.note}</div>}
                      <ReviewEvidence source={r} />
                      {r.related && (
                        <div className="feed-note related-source">
                          Related source · {ext(r.related.url, r.related.title)}
                        </div>
                      )}
                      {matched.length > 0 ? (
                        <div className="hit-list">
                          {matched.map((s) => (
                            <span key={s}>
                              {nameOf(s)}
                              {r.terms?.[s] && r.terms[s].toLowerCase() !== nameOf(s).toLowerCase()
                                ? ' · ' + r.terms[s]
                                : ''}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div className="feed-note">
                          {r.status !== 'ok' || outdated(r.checkedAt)
                            ? 'No verified name match from this check.'
                            : 'No direct ' +
                              (slug ? nameOf(slug) + ' ' : '') +
                              'match in the scanned text.'}
                        </div>
                      )}
                      {r.guide && <Guidance guide={r.guide} slug={slug} />}
                    </div>
                  )
                })}
                {state.note && <div className="feed-note">{state.note}</div>}
              </div>
            </li>
          )
        })}
      </ol>
    </>
  )
}

function listBills(data: Snapshot, code: string, slug: string) {
  return Object.entries(data.bills.states)
    .filter(([k]) => (code ? k === code : allStates.includes(k)))
    .flatMap(([k, group]) =>
      group.items.filter((i) => !slug || i.compounds.includes(slug)).map((item) => ({ k, item })),
    )
    .sort((a, b) => b.item.date.localeCompare(a.item.date))
}
function BillRows({ rows }: { rows: { k: string; item: BillItem }[] }) {
  return (
    <ol className="feed-results">
      {rows.map(({ k, item: b }, i) => (
        <li key={k + b.id + (b.session || '') + i}>
          <div className="feed-date">
            {b.date || 'Undated'}
            <div>{statuses[b.status]}</div>
          </div>
          <div>
            <div className="feed-tags">
              {stateName(k)} · {b.id} {b.session ? ' · ' + b.session : ''}
            </div>
            <h3>{ext(b.url, b.title)}</h3>
            <div className="feed-note">{b.action}</div>
            <div className="bill-bottom">
              <span>
                {b.compounds.length
                  ? b.compounds
                      .map((s) => nameOf(s) + (b.textOnly?.includes(s) ? ' (text only)' : ''))
                      .join(' · ')
                  : 'Broad topic match'}
              </span>
              {b.textUrl && b.textUrl !== b.url && ext(b.textUrl, 'Bill text')}
            </div>
          </div>
        </li>
      ))}
    </ol>
  )
}
function Bills({
  data,
  slug,
  code,
  limit,
  filter,
}: {
  data: Snapshot
  slug: string
  code: string
  limit: number
  filter: Filter
}) {
  const all = listBills(data, code, slug)
  const result = all.filter((x) => filter === 'all' || x.item.status === filter)
  const info = data.bills.states[code]
  const issues = Object.entries(data.bills.states).filter(
    ([k, x]) =>
      (!code ? allStates.includes(k) : code === k) && (x.status !== 'ok' || outdated(x.checkedAt)),
  )
  return (
    <>
      <div className="meta-row">
        <strong>
          {result.length} matching {result.length === 1 ? 'record' : 'records'}
        </strong>
        {info ? stamp(info) : <span>50 states · {isoDay(data.bills.checkedAt)}</span>}
      </div>
      {info && (
        <div className="feed-note">
          {ext(info.url, stateName(code) + ' source')}
          {info.sourceAt ? ' · Data export ' + isoDay(info.sourceAt) : ''}
          {info.latestAction ? ' · Latest action in export ' + info.latestAction : ''}
          {info.scanned ? ' · ' + info.scanned.toLocaleString('en-US') + ' bills screened' : ''}
        </div>
      )}
      {info?.note && <div className="feed-note">{info.note}</div>}
      {issues.length > 0 && (
        <div className="feed-notice">
          Partial or older results for {issues.map(([k]) => k).join(', ')}. Verify with the legislature.
        </div>
      )}
      <p className="feed-note">
        Matches include titles, topics, selected summaries and available bill text. A mention can be
        incidental or from an earlier version. Potentially active indicates a procedural action within
        the last year in a session listed as current. Confirm the session and final text. Action dates
        are not effective dates and enacted provisions can have conditions.
      </p>
      {result.length ? (
        <BillRows rows={result.slice(0, limit)} />
      ) : (
        <p className="feed-notice">
          No matching bills found under these filters. A bill can mention a substance only in the full
          text, or use a broader term. Try all compounds or check the legislature.
        </p>
      )}
      <div className="feed-note">
        Adapted from {ext('https://getgovbot.org/', 'Govbot (Chi Hack Night)')} ·{' '}
        {ext('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')}. PsychNet filters and
        classifies the records.
      </div>
    </>
  )
}

export function Updates() {
  const { data, origin, observedAt } = useCurrent()
  const [tab, view] = useState<Tab>('research')
  const [slug, select] = useState('')
  const [code, region] = useState('')
  const [filter, change] = useState<Filter>('all')
  const [selection, narrow] = useState<Selection>('all')
  const [limit, count] = useState(12)
  useEffect(() => {
    const sync = () => {
      const p = new URLSearchParams(location.search)
      const target = p.get('view') as Tab
      view(tabs.includes(target) ? target : 'research')
      const s = p.get('compound') || ''
      const k = p.get('state')?.toUpperCase() || ''
      const d = p.get('documents') as Selection
      narrow(Object.hasOwn(selections, d) ? d : 'all')
      const f = p.get('status') as Filter
      select(slugs.includes(s) ? s : '')
      region(allStates.includes(k) || (target === 'bills' && (k === 'US' || k === 'DC')) ? k : '')
      change(Object.hasOwn(statuses, f) ? f : 'all')
      count(12)
    }
    const id = window.requestAnimationFrame(sync)
    window.addEventListener('popstate', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      cancelAnimationFrame(id)
    }
  }, [])
  function set(next: Tab, compound = slug, area = code, status = filter, documents = selection) {
    if (next === 'laws' && !allStates.includes(area)) area = ''
    view(next)
    select(compound)
    region(area)
    change(status)
    narrow(documents)
    count(12)
    const params = new URLSearchParams({ view: next })
    if (compound) params.set('compound', compound)
    if (next !== 'research' && area) params.set('state', area)
    if (next === 'laws' && documents !== 'all') params.set('documents', documents)
    if (next === 'bills' && status !== 'all') params.set('status', status)
    history.replaceState(null, '', location.pathname + '?' + params)
  }
  const bills = data ? listBills(data, code, slug) : []
  const paperCount = data
    ? new Set(
        Object.entries(data.research.compounds)
          .filter(([s]) => !slug || s === slug)
          .flatMap(([, r]) => r.items.map((i) => i.id)),
      ).size
    : 0
  const length =
    tab === 'research'
      ? paperCount
      : tab === 'bills'
        ? bills.filter((x) => filter === 'all' || x.item.status === filter).length
        : 0
  return (
    <section className="watch" data-origin={origin} aria-label="Daily source updates">
      <div className="feed-head">
        <div role="group" aria-label="Update type" className="feed-nav">
          {tabs.map((t) => {
            const Icon = { research: BookOpen, laws: Scale, bills: FileText }[t]
            return (
              <button type="button" aria-pressed={t === tab} key={t} onClick={() => set(t)}>
                <Icon aria-hidden size={16} />
                {titles[t]}
              </button>
            )
          })}
        </div>
        <Freshness />
      </div>
      {data && <SourceHealth data={data} now={observedAt} daily={origin === 'daily'} />}
      <div className="feed-tools">
        <label>
          Compound
          <select className="field" value={slug} onChange={(e) => set(tab, e.target.value)}>
            <option value="">All compounds</option>
            {options.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {tab !== 'research' && (
          <label>
            Jurisdiction
            <select className="field" value={code} onChange={(e) => set(tab, slug, e.target.value)}>
              <option value="">All 50 states</option>
              {tab === 'bills' && data?.bills.states.US && <option value="US">U.S. Congress</option>}
              {states
                .filter((s) => s.code !== 'DC' || (tab === 'bills' && data?.bills.states.DC))
                .map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name}
                  </option>
                ))}
            </select>
          </label>
        )}
        {tab === 'laws' && (
          <label>
            State documents
            <select
              className="field"
              value={selection}
              onChange={(e) => set(tab, slug, code, filter, e.target.value as Selection)}
            >
              {Object.entries(selections).map(([s, t]) => (
                <option key={s} value={s}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        )}
        {tab === 'bills' && (
          <label>
            Bill status
            <select
              className="field"
              value={filter}
              onChange={(e) => set(tab, slug, code, e.target.value as Filter)}
            >
              <option value="all">All stages ({bills.length})</option>
              {Object.entries(statuses).map(([k, t]) => (
                <option key={k} value={k}>
                  {t} ({bills.filter((x) => x.item.status === k).length})
                </option>
              ))}
            </select>
          </label>
        )}
        {tab === 'research' && (
          <p className="feed-note">
            Research is international. These automatically indexed titles have not been reviewed by
            PsychNet. Publication dates can be estimates.
          </p>
        )}
      </div>
      {data && (
        <div className="feed-content">
          {tab === 'research' && (
            <>
              <Papers data={data} slug={slug} limit={limit} />
            </>
          )}
          {tab === 'laws' && <Laws data={data} slug={slug} code={code} selection={selection} />}
          {tab === 'bills' && (
            <Bills data={data} slug={slug} code={code} filter={filter} limit={limit} />
          )}
          {length > limit && (
            <button className="btn feed-next" onClick={() => count(limit + 12)}>
              Show more ({length - limit} remaining)
            </button>
          )}
          {tab === 'research' && (
            <details className="change-info">
              <summary>Notices on reviewed papers · {data.research.audit.notices.length}</summary>
              <p>
                {data.research.audit.checked} of {data.research.audit.total} PubMed records checked.{' '}
                {stamp(data.research.audit)}
              </p>
              <PublicationNotices ids={data.research.audit.notices.map((n) => n.id)} />
            </details>
          )}
          <details className="change-info">
            <summary>Coverage and update history</summary>
            <p>
              Checks are scheduled daily at 09:37 UTC. The dates below show when sources were queried.
              Publication and effective dates vary. Failed checks retain earlier records when available.
            </p>
            <ul>
              <li>
                Research · {isoDay(data.research.checkedAt)} ·{' '}
                {ext('https://europepmc.org/RestfulWebService', 'Europe PMC')} · up to 15 recent PubMed
                title matches per compound
              </li>
              <li>
                State law · {isoDay(data.laws.checkedAt)} · <LawCoverage data={data} />
              </li>
              <li>
                Legislation · {isoDay(data.bills.checkedAt)} ·{' '}
                {ext('https://getgovbot.org/download/', 'Govbot')} · titles and metadata, with coverage
                varying by session
              </li>
            </ul>
            <p>
              {ext(
                'https://github.com/graytomas11-crypto/PsychNet/actions/workflows/refresh.yml',
                'Daily checks',
              )}{' '}
              ·{' '}
              {ext('https://github.com/graytomas11-crypto/PsychNet/commits/data-live/', 'Data history')}
            </p>
          </details>
        </div>
      )}
    </section>
  )
}

export function RelatedResearch({ slug, ids }: { slug: string; ids: string[] }) {
  const { data } = useCurrent()
  return (
    <section id="recent" className="watch watch-compact" aria-label="Recent publications">
      <div className="feed-head">
        <h2>Recent research</h2>
        <Freshness compact />
      </div>
      <p className="feed-note">
        Recently indexed titles are separate from the reviewed findings above. Check the full paper
        before drawing conclusions.
      </p>
      <PublicationNotices ids={ids} />
      {data && <Papers data={data} slug={slug} limit={3} />}
      <div className="watch-links">
        <Link href={moreLink('research', slug)}>More papers</Link>
        <Link href={moreLink('laws', slug)}>State laws</Link>
        <Link href={moreLink('bills', slug)}>Legislation</Link>
      </div>
    </section>
  )
}

export function StateDigest({ code, expanded = false }: { code: string; expanded?: boolean }) {
  const { data } = useCurrent()
  const isState = allStates.includes(code)
  const [slug, select] = useState('')
  const bills = data ? listBills(data, code, slug) : []
  const laws = data?.laws.states[code]
  return (
    <section
      className={'watch ' + (expanded ? 'watch-compact' : 'watch-mini')}
      aria-label="State monitoring"
    >
      <div className="feed-head">
        <h2>{expanded ? 'State law & legislation' : 'Daily source checks'}</h2>
        {expanded && <Freshness compact />}
      </div>
      {expanded && (
        <label>
          Track a compound
          <select className="field" value={slug} onChange={(e) => select(e.target.value)}>
            <option value="">All compounds</option>
            {options.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {isState && laws && !expanded && (
        <div className="feed-note">
          {laws.sources.length} state {laws.sources.length === 1 ? 'source' : 'sources'} · {stamp(laws)}
        </div>
      )}
      {expanded && data && isState && <Laws data={data} code={code} slug={slug} />}
      {expanded && data && code === 'US' && <Federal data={data} slug={slug} />}
      {expanded && data && data.bills.states[code] && (
        <>
          <div className="meta-row">
            <h3>Legislation</h3>
            {stamp(data.bills.states[code])}
          </div>
          <div className="feed-note">
            Adapted from {ext('https://getgovbot.org/', 'Govbot (Chi Hack Night)')} ·{' '}
            {ext('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')}. Check the latest action
            and text before relying on a bill’s status.
          </div>
          {bills.length ? (
            <BillRows rows={bills.slice(0, 3)} />
          ) : (
            <p>No matching bill in this feed. {ext(data.bills.states[code].url, 'Check the source')}</p>
          )}
        </>
      )}
      <div className="watch-links">
        {isState && <Link href={moreLink('laws', slug, code)}>Law sources</Link>}
        <Link href={moreLink('bills', slug, code)}>
          Track bills{data && data.bills.states[code] ? ' (' + bills.length + ')' : ''}
        </Link>
      </div>
    </section>
  )
}

// Only link an identical legislative record, including the session.
// New York publishes each amendment under the original measure URL.
export function BillUpdate({ code, url }: { code: string; url: string }) {
  const { data } = useCurrent()
  function canonical(value: string) {
    const record = new URL(value.toLowerCase())
    record.searchParams.sort()
    if (record.hostname === 'www.nysenate.gov')
      record.pathname = record.pathname.replace(/\/amendment\/[a-z]+$/, '')
    return record.href
  }
  const group = data?.bills.states[code]
  const bill = group?.items.find((i) => canonical(i.url) === canonical(url))
  return (
    <div className="feed-note">
      {group && bill ? (
        <div>
          {ext(bill.url, 'Latest indexed action')} · {bill.date || 'Undated'} · {bill.action}
          <div>
            {stamp(group)} · {ext('https://getgovbot.org/', 'Govbot')} ·{' '}
            {ext('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')}
          </div>
        </div>
      ) : (
        'This reviewed excerpt may predate amendments.'
      )}
      <Link className="source-link" href={moreLink('bills', '', code)}>
        Track legislation in {stateName(code)}
      </Link>
    </div>
  )
}
