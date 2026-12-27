'use client'
import { useEffect, useMemo, useRef } from 'react'
import { ChevronDown, CircleCheck, CircleAlert, Download, History, Archive } from 'lucide-react'
import { feedNames, sourceCSV, sourceIssues, sourceRows } from '@/lib/source-health'
import { newest, type Feed, type Snapshot } from '@/lib/updates'

const groups: Feed[] = ['research', 'laws', 'federal', 'bills']
const kind = {
  research: 'Literature search',
  laws: 'Legal document',
  federal: 'Schedule entry',
  bills: 'Legislature',
}
const unit = { research: 'searches', laws: 'documents', federal: 'compounds', bills: 'legislatures' }
const stamp = (value: string | null) =>
  value ? new Date(value).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'No check date'

export function SourceHealth({ data, daily, now }: { data: Snapshot; daily: boolean; now: number }) {
  // Use only the displayed publication. No external call is required to open
  // the panel or download it. Filter selections never enter the file.
  const panel = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    function followLink() {
      if (location.hash !== '#source-checks' || !panel.current) return
      panel.current.open = true
      panel.current.scrollIntoView()
      panel.current.querySelector('summary')?.focus({ preventScroll: true })
    }
    followLink()
    window.addEventListener('hashchange', followLink)
    return () => window.removeEventListener('hashchange', followLink)
  }, [])
  const { rows, issues } = useMemo(() => {
    return { rows: sourceRows(data, now), issues: sourceIssues(data, now) }
  }, [data, now])
  const review = rows.filter((r) => r.review)
  const guides = rows.filter((r) => r.kind === 'Agency guide')
  const audit = data.research.audit
  const legislatures = Object.values(data.bills.states)
  const partial = legislatures.filter((s) => s.status === 'partial').length
  const scanned = legislatures.reduce((sum, s) => sum + (s.scanned || 0), 0)
  const notices =
    partial === 1 ? '1 index has partial details' : partial + ' indexes have partial details'
  const Icon = !daily ? Archive : issues.length ? CircleAlert : CircleCheck
  const notes = {
    research: audit.checked + ' of ' + audit.total + ' reviewed papers checked for notices',
    laws:
      guides.filter((g) => !g.review).length +
      ' of ' +
      guides.length +
      ' agency guides checked separately',
    federal:
      (data.federal.source === 'govinfo' ? 'GovInfo' : 'eCFR') + ' edition dated ' + data.federal.asOf,
    bills: partial ? notices : scanned.toLocaleString('en-US') + ' bill titles in the export',
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob(['\uFEFF', sourceCSV(rows, daily)], { type: 'text/csv;charset=utf-8' }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = 'PsychNet-source-checks-' + newest(data).slice(0, 10) + '.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
  return (
    <details
      ref={panel}
      id="source-checks"
      className="source-health"
      data-edition={daily ? 'daily' : 'saved'}
    >
      <summary>
        <span className="health-heading">
          <Icon size={17} aria-hidden />
          Source checks
        </span>
        <span className="health-state">
          {!daily
            ? 'Saved records'
            : issues.length === 0
              ? 'All four feeds checked within 48 hours'
              : issues.length === 1
                ? feedNames[issues[0]] + ' needs review'
                : issues.length + ' feeds need review'}
        </span>
        <ChevronDown className="health-chevron" size={19} aria-hidden />
      </summary>
      <div className="health-body">
        <p>
          {!daily && 'These are saved results. '}Counts show completed checks within 48 hours across all
          compounds and jurisdictions. Check dates can differ from publication and effective dates.
        </p>
        <div className="health-grid">
          {groups.map((key) => {
            const records = rows.filter((r) => r.kind === kind[key])
            return (
              <div key={key} className="health-item" data-feed={key}>
                <h3>{feedNames[key]}</h3>
                <div className="health-count">
                  <strong>{records.filter((r) => !r.review).length}</strong> of {records.length}{' '}
                  {unit[key]}
                </div>
                <div>{notes[key]}</div>
                {issues.includes(key) && <strong className="health-flag">Review needed</strong>}
                <span className="health-date">{stamp(data[key].checkedAt)}</span>
              </div>
            )
          })}
        </div>
        {review.length > 0 && (
          <details className="health-exceptions">
            <summary>Partial, older or unavailable checks ({review.length})</summary>
            <ul>
              {review.map((r, i) => (
                <li key={i}>
                  <span>
                    {r.area} · {r.kind}
                  </span>
                  {r.url ? (
                    <a href={r.url} target="_blank" rel="noreferrer">
                      {r.label}
                    </a>
                  ) : (
                    <span>{r.label}</span>
                  )}
                  <span>
                    {r.status} · {stamp(r.checkedAt)}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
        <div className="health-actions">
          <button type="button" onClick={download}>
            <Download aria-hidden size={16} />
            Download source checks (CSV)
          </button>
          <a
            href="https://github.com/graytomas11-crypto/PsychNet/actions/workflows/refresh.yml"
            rel="noreferrer"
            target="_blank"
          >
            <History size={16} aria-hidden />
            Browser test history
          </a>
        </div>
      </div>
    </details>
  )
}
