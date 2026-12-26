'use client'
import { useState } from 'react'
import { Search } from 'lucide-react'
import { Cite } from './Citations'
import type { Study } from '@/lib/types'

export default function Library({ studies }: { studies: Omit<Study, 'chunks'>[] }) {
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('')
  const matches = studies.filter(
    (s) =>
      (!kind || s.kind === kind) &&
      q
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((word) =>
          [s.title, s.abstract, s.venue, s.year, s.id, ...s.compounds]
            .join(' ')
            .toLowerCase()
            .includes(word),
        ),
  )
  return (
    <section>
      <div className="flex gap-3 mb-5 flex-col sm:flex-row">
        <div className="relative flex-1">
          <Search size={18} className="absolute top-3.5 left-4 muted" />
          <input
            className="field"
            style={{ paddingLeft: 44 }}
            type="search"
            aria-label="Search sources"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by compound, topic or PMID"
          />
        </div>
        <select
          className="field"
          style={{ maxWidth: 225 }}
          aria-label="Source type"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          <option value="">All source types</option>
          <option value="study">Primary studies</option>
          <option value="review">Reviews</option>
          <option value="regulatory">FDA documents</option>
        </select>
      </div>
      <p className="muted text-sm mb-5" aria-live="polite">
        {matches.length} of {studies.length} sources
      </p>
      {matches.length === 0 && (
        <button
          className="btn"
          onClick={() => {
            setQ('')
            setKind('')
          }}
        >
          Clear filters
        </button>
      )}
      {matches.map((s) => (
        <article className="py-6 border-t border-[#dce2dc]" key={s.id}>
          <div className="text-sm muted mb-2">
            {s.venue} · {s.year} ·{' '}
            {s.kind === 'regulatory' ? 'FDA document' : s.kind === 'review' ? 'Review' : 'Primary study'}
          </div>
          <h3>
            <a className="hover:underline" target="_blank" rel="noreferrer" href={s.url}>
              {s.title}
            </a>
          </h3>
          <p className="mt-3">
            {s.abstract}
            <Cite ids={[s.id]} sources={studies} />
          </p>
        </article>
      ))}
    </section>
  )
}
