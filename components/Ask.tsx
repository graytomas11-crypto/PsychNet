'use client'
import { PublicationNotices } from './Updates'
import ModelControl from './ModelControl'
import { submitRequest } from '@/lib/transport'
import { pagesBase, livePages } from '@/lib/hosting'
import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowRight, BookOpenCheck, LoaderCircle, Search, X } from 'lucide-react'
import type { Answer } from '@/lib/types'
import { Cite, ReferenceList } from './Citations'
const suggestions = ['Psilocybin and depression', 'MDMA for PTSD', 'Ketamine risks']
export default function Ask({ provider }: { provider: boolean }) {
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<Answer & { question: string }>()
  const [working, setWorking] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  // Focus as the answer mounts. A delayed animation frame could steal
  // focus from the next question after the answer was already visible.
  useLayoutEffect(() => {
    if (result) panel.current?.focus()
  }, [result])
  async function ask(q: string) {
    if (working || !q.trim()) {
      input.current?.focus()
      return
    }
    setQuery(q)
    setWorking(true)
    setResult(undefined)
    try {
      const res = await submitRequest('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q }),
      })
      if (!res.ok) throw Error()
      setResult({ ...(await res.json()), question: q })
    } catch {
      setResult({
        question: q,
        message: 'The search service is unavailable. Try again or open a compound profile.',
        claims: [],
        sources: [],
      })
    } finally {
      setWorking(false)
    }
  }
  return (
    <>
      <section className="hero">
        <div className="wrap hero-inner">
          <div
            className="hero-art"
            style={{ backgroundImage: 'url(' + pagesBase + '/field-study-silver.png)' }}
            aria-hidden
          />
          <div className="hero-copy">
            <div className="kicker">
              <span aria-hidden />
              Science Explorer
            </div>
            <h1>
              Psychedelic <em>science</em>
            </h1>
            <p>Ask questions. Explore compounds. Trace every answer to its source.</p>
            <form
              className="question"
              onSubmit={(e) => {
                e.preventDefault()
                ask(query)
              }}
            >
              <Search size={22} aria-hidden />
              <input
                ref={input}
                aria-label="Ask a research question"
                maxLength={480}
                value={query}
                readOnly={working}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask a research question…"
                required
              />
              <button className="btn btn-primary" disabled={working} aria-label="Ask question">
                Ask{' '}
                {working ? (
                  <LoaderCircle className="animate-spin" size={18} />
                ) : (
                  <ArrowRight size={18} />
                )}
              </button>
            </form>
            <div className="suggestions">
              <span>Try</span>
              {suggestions.map((s) => (
                <button disabled={working} key={s} onClick={() => ask(s)}>
                  {s}
                </button>
              ))}
            </div>
            <ModelControl />
            {provider && <small>Questions may go to a model provider. Omit personal details.</small>}
          </div>
        </div>
      </section>
      <div aria-live="polite" className="wrap">
        {working && (
          <p className="mt-6" role="status">
            {livePages
              ? 'Checking your question against the research library…'
              : 'Searching the evidence…'}
          </p>
        )}
        {result && (
          <div className="panel answer" ref={panel} tabIndex={-1}>
            <div className="flex justify-between items-center gap-3">
              <div className="eyebrow flex gap-2 items-center">
                <BookOpenCheck size={18} />
                Research Q&amp;A
              </div>
              <button
                aria-label="Close answer"
                className="icon-btn"
                onClick={() => {
                  setResult(undefined)
                  setQuery('')
                  input.current?.focus()
                }}
              >
                <X size={19} />
              </button>
            </div>
            <h2>{result.question}</h2>
            {result.message && <p>{result.message}</p>}
            {result.claims.map((c) => (
              <p key={c.text}>
                {c.text}
                <Cite ids={c.sources} sources={result.sources} />
              </p>
            ))}
            {result.sources.length > 0 && <PublicationNotices ids={result.sources.map((s) => s.id)} />}
            {result.sources.length > 0 && (
              <details>
                <summary>
                  {result.sources.length} cited {result.sources.length === 1 ? 'source' : 'sources'} ·{' '}
                  {result.mode}
                </summary>
                <ReferenceList sources={result.sources} />
              </details>
            )}
          </div>
        )}
      </div>
    </>
  )
}
