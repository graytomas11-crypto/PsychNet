'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Search, MapPinned } from 'lucide-react'
import states from '@/data/states.json'
import profiles from '@/data/policies.json'
import { stateForZip } from '@/lib/civic/zip'
import { Cite } from './Citations'
import { tiers } from '@/lib/tiers'
const stateInfo = (code: string) => profiles.find((p) => p.code === code)
const federal = stateInfo('US')!
const small = ['MA', 'RI', 'NJ', 'VT', 'NH', 'CT', 'DC', 'DE', 'MD', 'HI']
export default function MapLookup() {
  const [code, setCode] = useState('OR')
  const [zip, setZip] = useState('')
  const [issue, setIssue] = useState('')
  const [hover, setHover] = useState('')
  const profile = stateInfo(code)
  const name = states.find((s) => s.code === code)?.name ?? 'United States'
  const tier = tiers[profile?.tier ?? 'unknown']
  function choose(value: string) {
    setIssue('')
    setZip('')
    setCode(value)
  }
  return (
    <div className="map-layout">
      <div className="panel map-panel">
        <div className="flex items-center justify-between gap-2">
          <strong className="flex items-center gap-2">
            <MapPinned size={18} />
            U.S. jurisdictions
          </strong>
          <span className="text-sm muted">{hover || name}</span>
        </div>
        <svg className="us-map" viewBox="-5 -5 985 620" role="group" aria-label="Choose a U.S. state">
          {[...states]
            .sort((a, b) => Number(a.code === code) - Number(b.code === code))
            .map((s) => {
              const status = stateInfo(s.code)?.tier || 'unknown'
              const selected = s.code === code
              return (
                <g key={s.code}>
                  <path
                    d={s.d}
                    fill={tiers[status].color}
                    role="button"
                    tabIndex={0}
                    aria-label={s.name + ' · ' + tiers[status].title}
                    aria-pressed={selected}
                    onMouseEnter={() => setHover(s.name)}
                    onMouseLeave={() => setHover('')}
                    onFocus={() => setHover(s.name)}
                    onBlur={() => setHover('')}
                    onClick={() => choose(s.code)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        choose(s.code)
                      }
                    }}
                  >
                    <title>{s.name + ' · ' + tiers[status].title}</title>
                  </path>
                  {!small.includes(s.code) && (
                    <text
                      x={s.center[0]}
                      y={s.center[1] + 5}
                      textAnchor="middle"
                      fill={['unknown', 'legislation', 'enacted'].includes(status) ? '#1c3c34' : 'white'}
                    >
                      {s.code}
                    </text>
                  )}
                </g>
              )
            })}
        </svg>
        <div className="legend">
          {Object.values(tiers).map((s) => (
            <span key={s.title}>
              <i style={{ backgroundColor: s.color }} />
              {s.title}
            </span>
          ))}
        </div>
      </div>
      <div className="panel lookup">
        <label>
          State or district
          <select className="field mt-1" value={code} onChange={(e) => choose(e.target.value)}>
            <option value="US">Federal baseline</option>
            {states.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault()
            const match = stateForZip(zip)
            if (!match) setIssue('No U.S. ZIP match. Select a state instead.')
            else {
              setIssue('')
              setCode(match)
            }
          }}
        >
          <label htmlFor="postal">Or enter a ZIP code</label>
          <div className="flex gap-2 mt-1">
            <input
              required
              id="postal"
              className="field min-w-0"
              value={zip}
              placeholder="e.g. 80202"
              inputMode="numeric"
              maxLength={5}
              pattern="[0-9]{5}"
              onChange={(e) => {
                setZip(e.target.value)
                setIssue('')
              }}
            />
            <button className="btn btn-primary" aria-label="Find state">
              <Search size={17} />
            </button>
          </div>
          {issue && (
            <p className="text-red-800 text-sm mt-2" role="alert">
              {issue}
            </p>
          )}
        </form>
        <div aria-live="polite" className="mt-6 border-t border-[#dce2dc] pt-5">
          <h2>{name}</h2>
          <span className="tier">
            <i style={{ backgroundColor: tier.color }} />
            {tier.title}
          </span>
          <p className="text-[15px] mb-4">
            {profile
              ? profile.summary
              : 'We haven’t reviewed state law here. See the federal baseline and check current state and local rules.'}
            {profile && <Cite ids={profile.summarySources} sources={profile.sources} />}
          </p>
          <p className="muted text-xs mb-4">
            {profile ? 'Reviewed ' : 'Federal review '}
            {(profile || federal).reviewed}
          </p>
          <Link className="btn btn-primary w-full" href={'/policy/' + code.toLowerCase()}>
            {profile ? 'View policy details' : 'View federal baseline'}
            <ArrowRight size={17} />
          </Link>
        </div>
      </div>
    </div>
  )
}
