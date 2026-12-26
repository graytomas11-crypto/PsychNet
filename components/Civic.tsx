'use client'
import ModelControl from './ModelControl'
import { submitRequest } from '@/lib/transport'
import { pagesBase, livePages } from '@/lib/hosting'

import { useRef, useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Copy,
  FilePenLine,
  Mail,
  MapPin,
  Phone,
  Plus,
  Search,
} from 'lucide-react'
import {
  angles,
  directories,
  levels,
  mailLink,
  officeText,
  validEmail,
  type Format,
  type Level,
  type Lookup,
  type Representative,
} from '@/lib/civic/shared'
import { unsafe } from '@/lib/safety'

type Draft = { format: Format; mode: string; subject: string; body: string }
const label = 'block text-sm font-semibold mb-1.5'
const separator = 'border-t border-[#dce4df] pt-5'
const linkClass =
  'inline-flex items-center gap-1 text-sm font-medium text-[#145442] underline underline-offset-4'
const issue = 'text-sm text-[#963926]'

function OfficialLinks() {
  return (
    <div className={separator}>
      <h3 className="text-sm font-semibold">Verify an office</h3>
      <p className="muted mt-1 mb-3 text-sm">
        ZIP codes can span districts. Confirm your address and recipient before contacting an office.
      </p>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {levels.map((level) => (
          <a
            key={level}
            className={linkClass}
            href={directories[level]}
            target="_blank"
            rel="noreferrer"
          >
            {level === 'Federal' ? 'U.S. House' : level}
            <ArrowUpRight size={14} />
          </a>
        ))}
        <a
          className={linkClass}
          href="https://www.senate.gov/senators/senators-contact.htm"
          target="_blank"
          rel="noreferrer"
        >
          U.S. Senate
          <ArrowUpRight size={14} />
        </a>
      </div>
    </div>
  )
}

function AddOffice({ onSave }: { onSave: (office: Representative) => void }) {
  const [error, setError] = useState('')
  function saveOffice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const get = (key: string) => String(data.get(key) ?? '').trim()
    const name = get('name'),
      district = get('district'),
      committee = get('committee'),
      email = get('email')
    if (!officeText(name) || !officeText(district) || (committee && !officeText(committee))) {
      return setError('Use plain text for the office, district and committee.')
    }
    if (email && !validEmail(email)) return setError('Enter a single office email or leave it blank.')
    onSave({
      name,
      district,
      committee: committee || undefined,
      email,
      source: 'manual',
      level: get('level') as Level,
      id: 'manual',
    })
    setError('')
    const details = event.currentTarget.closest('details')
    if (details) details.open = false
  }
  return (
    <details className={separator}>
      <summary className="cursor-pointer text-sm font-semibold text-[#145442]">
        Enter an official’s details
      </summary>
      <form onSubmit={saveOffice} className="mt-4 space-y-3">
        <label className="block">
          <span className={label}>Level of government</span>
          <select className="field w-full" name="level">
            {levels.map((level) => (
              <option key={level}>{level}</option>
            ))}
          </select>
        </label>
        {[
          ['name', 'Title and full name', 'Representative …'],
          ['district', 'District or area', 'District 4'],
          ['committee', 'Committee (optional)', 'Health Committee'],
          ['email', 'Office email (optional)', 'Public office address'],
        ].map(([key, title, hint]) => (
          <label className="block" key={key}>
            <span className={label}>{title}</span>
            <input
              type={key === 'email' ? 'email' : 'text'}
              maxLength={120}
              name={key}
              required={key === 'name' || key === 'district'}
              className="field w-full"
              placeholder={hint}
            />
          </label>
        ))}
        {error && (
          <p role="alert" className={issue}>
            {error}
          </p>
        )}
        <button className="btn" type="submit">
          <Plus size={16} />
          Use this official
        </button>
      </form>
    </details>
  )
}

export default function Civic() {
  const [lookup, setLookup] = useState<Lookup | null>(null)
  const [manual, setManual] = useState<Representative | null>(null)
  const [selected, setSelected] = useState('')
  const [pending, setPending] = useState<'lookup' | 'draft' | null>(null)
  const [lookupError, setLookupError] = useState('')
  const [draftError, setDraftError] = useState('')
  const [format, setFormat] = useState<Format>('email')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [copyState, setCopyState] = useState('')
  const draftField = useRef<HTMLTextAreaElement>(null)
  const people = [...(manual ? [manual] : []), ...(lookup?.people ?? [])]
  const recipient = people.find((person) => person.id === selected)
  const practice = recipient?.source === 'sample'
  const live = lookup?.people.some((person) => person.source === 'openstates')

  async function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const zip = new FormData(event.currentTarget).get('zip')
    setPending('lookup')
    setLookupError('')
    setDraftError('')
    setLookup(null)
    setSelected('')
    try {
      const res = await submitRequest('/api/representatives', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zip }),
      })
      const data = await res.json()
      if (!res.ok) return setLookupError(data.error)
      const result = data as Lookup
      setLookup(result)
      setSelected((result.people.find((p) => p.source !== 'sample') ?? result.people[0])?.id ?? '')
      if (livePages && !result.people.length)
        setLookupError(
          'No offices could be confirmed. Check the official directories below or enter a verified office.',
        )
    } catch {
      setLookupError('Lookup is unavailable. You can enter an official’s details below.')
    } finally {
      setPending(null)
    }
  }

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!recipient) return
    const data = new FormData(event.currentTarget)
    const sender = String(data.get('sender') ?? '').trim() || '[Your name]'
    const detail = String(data.get('detail') ?? '').trim()
    if (unsafe(detail))
      return setDraftError(
        'Keep your note focused on a public policy question. Leave out sourcing, preparation and personal dosing requests.',
      )
    setPending('draft')
    setDraftError('')
    setCopyState('')
    const { name, level, district, committee } = recipient
    try {
      // Personal details are interpolated here, never sent to the API.
      const res = await submitRequest(
        '/api/draft',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            office: { name, level, district, committee },
            angle: data.get('angle'),
            format,
          }),
        },
        detail,
      )
      const result = await res.json()
      if (!res.ok) return setDraftError(result.error)
      const body = result.body
        .replace('[[NAME]]', () => sender)
        .replace('[[DETAIL]]', () => detail)
        .replace(/\n{3,}/g, '\n\n')
      setDraft({ ...result, body, format })
      requestAnimationFrame(() => draftField.current?.focus())
    } catch {
      setDraftError('The draft could not be prepared. Please try again.')
    } finally {
      setPending(null)
    }
  }

  async function copy() {
    if (!draft) return
    try {
      await navigator.clipboard.writeText(draft.body)
      setCopyState('Copied')
    } catch {
      draftField.current?.select()
      setCopyState('Text selected. Use your device’s Copy command.')
    }
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.2fr]">
      <section className="panel min-w-0 p-5 sm:p-7">
        <h2 className="mb-5 flex items-center gap-3 font-serif text-2xl">
          <MapPin size={22} className="text-[#145442]" />
          Find representatives
        </h2>
        <fieldset className="min-w-0 space-y-5" disabled={!!pending || !!draft}>
          <form onSubmit={find}>
            <label htmlFor="civic-zip" className={label}>
              ZIP code
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="civic-zip"
                required
                className="field min-w-0 flex-1 basis-28"
                name="zip"
                inputMode="numeric"
                pattern="[0-9]{5}"
                maxLength={5}
                autoComplete="postal-code"
                placeholder="e.g. 97201"
                onChange={() => {
                  setLookup(null)
                  setSelected(manual ? 'manual' : '')
                  setLookupError('')
                }}
              />
              <button className="btn btn-primary" type="submit" aria-label="Find representatives">
                <Search size={16} />
                {pending === 'lookup' ? 'Searching…' : 'Find'}
              </button>
            </div>
            <p className="muted mt-2 text-xs">
              Approximate locations from{' '}
              <a className="underline" target="_blank" rel="noreferrer" href="https://www.geonames.org/">
                GeoNames
              </a>
              .{' '}
              {livePages
                ? 'Census receives the ZIP area coordinates. GitHub serves public rosters for matching offices. ZIP codes can cross districts.'
                : pagesBase
                  ? 'This edition uses a sample directory. Enter a verified office to personalize a real draft.'
                  : 'Live lookups share a ZIP area point with OpenStates.'}
            </p>
          </form>
          {lookupError && (
            <p className={issue} role="alert">
              {lookupError}
            </p>
          )}
          {lookup && (
            <div aria-live="polite">
              <h3 className="font-semibold">
                {lookup.city}, {lookup.state}
              </h3>
              <p className="muted mt-1 text-sm">
                {livePages
                  ? 'Matches use one point in this ZIP. Confirm your district and officeholder by street address before sending. Some offices may be missing.'
                  : live
                    ? 'OpenStates matches are estimates. Offices labeled Sample are fictional.'
                    : 'Demo directory. All sample names, districts and committees are fictional. Enter a verified official below for a real message.'}
              </p>
            </div>
          )}
          {people.length > 0 && (
            <fieldset className="min-w-0 space-y-2">
              <legend className="sr-only">Choose a recipient</legend>
              {people.map((person) => (
                <label
                  key={person.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${person.id === selected ? 'border-[#145442] bg-[#f0f6f2]' : 'border-[#dce4df]'}`}
                >
                  <input
                    type="radio"
                    className="mt-1 shrink-0 accent-[#145442]"
                    name="recipient"
                    value={person.id}
                    checked={person.id === selected}
                    onChange={() => {
                      setSelected(person.id)
                      setDraftError('')
                    }}
                  />
                  <span className="min-w-0 space-y-0.5 wrap-anywhere">
                    <span className="block text-xs font-medium text-[#426653]">
                      {person.level} ·{' '}
                      {person.source === 'sample'
                        ? 'Sample'
                        : person.source === 'manual'
                          ? 'Entered by you'
                          : (person.sourceName ?? 'OpenStates')}
                    </span>
                    <strong className="block font-semibold">{person.name}</strong>
                    <span className="muted block">
                      {person.district}
                      {person.committee && ` · ${person.committee}`}
                    </span>
                    {person.phone && <span className="block">{person.phone}</span>}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {(recipient?.profileUrl || recipient?.sourceUrl) && (
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {recipient?.profileUrl && (
                <a className={linkClass} href={recipient.profileUrl} target="_blank" rel="noreferrer">
                  {livePages ? 'View official profile' : 'View selected official on OpenStates'}
                  <ArrowUpRight size={14} />
                </a>
              )}
              {recipient?.sourceUrl && (
                <a className={linkClass} href={recipient.sourceUrl} target="_blank" rel="noreferrer">
                  {recipient.sourceName} <ArrowUpRight size={14} />
                </a>
              )}
            </div>
          )}
          <AddOffice
            onSave={(office) => {
              setManual(office)
              setSelected(office.id)
              setDraftError('')
              setLookupError('')
            }}
          />
        </fieldset>
        <div className="mt-5">
          <OfficialLinks />
        </div>
      </section>
      <section className="panel min-w-0 p-5 sm:p-7">
        <h2 className="mb-5 flex items-center gap-3 font-serif text-2xl">
          <FilePenLine size={22} className="text-[#145442]" />
          {draft ? 'Review your draft' : 'Write your message'}
        </h2>
        <div className="mb-5">
          <ModelControl />
        </div>
        <form hidden={!!draft} onSubmit={generate}>
          <fieldset disabled={!!pending} className="min-w-0 space-y-5">
            <label className="block">
              <span className={label}>Advocacy angle</span>
              <select className="field w-full" name="angle">
                {angles.map((angle) => (
                  <option key={angle}>{angle}</option>
                ))}
              </select>
            </label>
            <fieldset className="min-w-0">
              <legend className={label}>Format</legend>
              <div className="grid grid-cols-2 gap-2">
                {(['email', 'phone'] as const).map((value) => (
                  <label
                    key={value}
                    className={`flex cursor-pointer items-center justify-center gap-2 rounded-lg border px-2 py-3 text-center text-sm font-medium focus-within:ring-2 focus-within:ring-[#145442] ${format === value ? 'border-[#145442] bg-[#f0f6f2] text-[#145442]' : 'border-[#dce4df]'}`}
                  >
                    <input
                      className="sr-only"
                      type="radio"
                      name="format"
                      value={value}
                      checked={format === value}
                      onChange={() => setFormat(value)}
                    />
                    {value === 'email' ? <Mail size={16} /> : <Phone size={16} />}
                    {value === 'email' ? 'Email' : 'Phone call script'}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="block">
              <span className={label}>Your name (optional)</span>
              <input
                className="field w-full"
                name="sender"
                maxLength={80}
                placeholder="How you’d like to sign"
              />
            </label>
            <label className="block">
              <span className={label}>Why this matters to you (optional)</span>
              <textarea
                className="field w-full resize-y"
                name="detail"
                rows={3}
                maxLength={400}
                placeholder="Share a specific concern or question in your own words."
              />
            </label>
            <p className="muted text-sm">
              Your name and note stay in this browser while drafting.{' '}
              {livePages && 'Review the request and follow-up question before sending.'}
              {!pagesBase &&
                'A configured AI provider may receive the office details, topic and format.'}
            </p>
            {draftError && (
              <p role="alert" className={issue}>
                {draftError}
              </p>
            )}
            <div>
              <button
                type="submit"
                className="btn btn-primary w-full"
                disabled={!recipient || !!pending}
              >
                {pending === 'draft' ? 'Preparing…' : 'Generate draft'}
              </button>
              {!recipient && (
                <p className="muted mt-2 text-center text-sm">Choose a recipient to get started.</p>
              )}
            </div>
          </fieldset>
        </form>
        {draft && recipient && (
          <div className="space-y-4">
            <p className="muted text-sm">
              {draft.mode.startsWith('Llama')
                ? draft.mode
                : draft.mode === 'ranked'
                  ? 'On-device AI · TinyBERT'
                  : draft.mode === 'assisted'
                    ? 'AI-assisted draft'
                    : 'Local template'}{' '}
              · {recipient.name}
            </p>
            {practice && (
              <p className="rounded-lg bg-[#faf4e6] p-3 text-sm text-[#704f1c]">
                Practice only. This recipient is fictional. Replace the sample details with a verified
                office before contacting anyone.
              </p>
            )}
            {draft.format === 'email' && (
              <label className="block">
                <span className={label}>Subject</span>
                <input
                  className="field w-full"
                  value={draft.subject}
                  onChange={(event) => setDraft({ ...draft, subject: event.target.value })}
                />
              </label>
            )}
            <label className="block">
              <span className={label}>{draft.format === 'phone' ? 'Phone call script' : 'Message'}</span>
              <textarea
                ref={draftField}
                className="field w-full resize-y"
                rows={draft.format === 'email' ? 14 : 10}
                value={draft.body}
                onChange={(event) => {
                  setDraft({ ...draft, body: event.target.value })
                  setCopyState('')
                }}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-primary"
                disabled={!draft.body.trim()}
                onClick={copy}
              >
                {copyState === 'Copied' ? <Check size={16} /> : <Copy size={16} />}
                {copyState === 'Copied' ? 'Copied' : 'Copy to clipboard'}
              </button>
              {draft.format === 'email' && (
                <a className="btn" href={mailLink(recipient, draft.subject, draft.body)}>
                  <Mail size={16} />
                  Open email app
                </a>
              )}
            </div>
            <p className="muted text-sm" role="status">
              {copyState || 'Review and personalize before sharing. PsychNet never sends messages.'}
            </p>
            {draft.format === 'email' && (
              <p className="muted text-sm wrap-anywhere">
                {recipient.email && !practice
                  ? `Confirm ${recipient.email} before sending.`
                  : 'Your email app will open with the recipient blank.'}
              </p>
            )}
            <button type="button" className={linkClass} onClick={() => setDraft(null)}>
              <ArrowLeft size={15} />
              Start another draft
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
