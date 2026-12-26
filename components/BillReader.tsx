'use client'
import { BillUpdate } from './Updates'
import ModelControl from './ModelControl'
import { submitRequest } from '@/lib/transport'
import { pagesBase, livePages } from '@/lib/hosting'
import { useState } from 'react'
import bills from '@/data/bills.json'
import type { Reading } from '@/lib/bills'
import { FileText, ArrowUpRight } from 'lucide-react'

export default function BillReader({ initial = bills[0].id }: { initial?: string }) {
  const [id, setID] = useState(initial)
  const [text, setText] = useState(bills.find((b) => b.id === initial)?.text || '')
  const [reading, setReading] = useState<Reading>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const bill = bills.find((b) => b.id === id)
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    setError('')
    setPending(true)
    setReading(undefined)
    try {
      const res = await submitRequest('/api/bills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, id: data.get('legiscan') || undefined }),
      })
      const result = await res.json()
      if (!res.ok) setError(result.error)
      else setReading(result)
    } catch {
      setError('The reader is unavailable. Please try again.')
    } finally {
      setPending(false)
    }
  }
  function reset() {
    setError('')
    setReading(undefined)
  }
  const url = reading?.url || bill?.url
  return (
    <section className="bill-reader mt-12" id="bills">
      <h2>Bill simplifier</h2>
      <p className="muted mt-2 mb-6">
        Read a selected provision in plain English or paste text from another bill.
      </p>
      <div className="mb-5">
        <ModelControl />
      </div>
      <div className="panel grid gap-8 lg:grid-cols-2">
        <form onSubmit={submit} className="min-w-0">
          <fieldset disabled={pending} className="space-y-4 min-w-0">
            <label className="block">
              Bill excerpt
              <select
                className="field mt-1"
                value={id}
                onChange={(e) => {
                  const value = e.target.value
                  setID(value)
                  setText(bills.find((b) => b.id === value)?.text || '')
                  reset()
                }}
              >
                {bills.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} {b.number} · {b.title}
                  </option>
                ))}
                <option value="">Paste my own text</option>
              </select>
            </label>
            {bill && <BillUpdate code={bill.code} url={bill.url} />}
            <label className="block">
              Legislative text
              <textarea
                id="raw-bill"
                required
                minLength={15}
                maxLength={16000}
                className="field mt-1 resize-y"
                rows={5}
                value={text}
                onChange={(e) => {
                  setText(e.target.value)
                  setID('')
                  reset()
                }}
              />
            </label>
            {!bill && livePages && (
              <p className="muted text-xs">
                Pasted text stays in your browser. AI receives only wording choices. Check the full text
                for exceptions.
              </p>
            )}
            {!bill && !pagesBase && (
              <>
                <label className="block">
                  LegiScan bill ID (optional)
                  <input
                    className="field mt-1"
                    inputMode="numeric"
                    name="legiscan"
                    pattern="[1-9][0-9]{0,9}"
                    onChange={reset}
                  />
                </label>
                <p className="text-xs muted">
                  Paste public bill text only. A configured model provider may receive this excerpt. Live
                  status lookup needs a LegiScan key.
                </p>
              </>
            )}
            <button className="btn btn-primary" type="submit">
              <FileText size={17} />
              {pending ? 'Reading…' : 'Summarize bill'}
            </button>
          </fieldset>
        </form>
        <div className="bg-[#f3f6f2] rounded-xl p-6 min-w-0 wrap-anywhere" aria-live="polite">
          <div className="eyebrow mb-1">Committee &amp; status</div>
          <p className="text-sm mb-2">
            {reading?.status || (bill ? bill.status + ' · Checked ' + bill.asOf : 'No record linked.')}
            {url && (
              <a
                className="cite"
                href={url}
                target="_blank"
                rel="noreferrer"
                aria-label="[1] Bill source"
              >
                [1]
              </a>
            )}
          </p>
          {reading?.note && <p className="text-sm muted">{reading.note}</p>}
          {url && (
            <a target="_blank" rel="noreferrer" href={url} className="text-link">
              View bill record <ArrowUpRight size={14} />
            </a>
          )}
          <h3 className="mt-6 mb-3">Plain-English Summary</h3>
          {error ? (
            <p role="alert" className="text-red-900">
              {error}
            </p>
          ) : reading ? (
            <>
              <ul className="list-disc pl-5 space-y-3 text-[15px]">
                {reading.bullets.map((b, i) => (
                  <li key={i}>
                    {b}
                    {bill ? (
                      <a className="cite" target="_blank" rel="noreferrer" href={bill.url}>
                        [1]
                      </a>
                    ) : (
                      <a className="cite" href="#raw-bill">
                        [input]
                      </a>
                    )}
                  </li>
                ))}
              </ul>
              <p className="text-xs muted mt-5">{reading.mode}</p>
            </>
          ) : (
            <p className="muted text-sm">
              Select “Summarize bill” to see three key points. Check the full text for exceptions.
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
