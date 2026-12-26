import { federal } from '@/lib/policy'
import { policies } from '@/lib/content'
import MapLookup from '@/components/MapLookup'
import { Cite } from '@/components/Citations'
import BillReader from '@/components/BillReader'
import Link from 'next/link'
export const metadata = { title: 'Policy Tracker' }
export default function PolicyTracker() {
  return (
    <div className="wrap inside">
      <div className="kicker">
        <span />
        Policy Tracker
      </div>
      <h1>Psilocybin laws by state</h1>
      <p className="lead">
        Compare {policies.length - 1} reviewed states and the federal baseline. A city’s enforcement
        policy may cover only part of a state. Verify the latest rules with the linked authorities.
      </p>
      <MapLookup />
      <div className="federal">
        <Link className="text-link" href="/policy/us">
          Federal baseline →
        </Link>
        <p>
          {federal.summary}
          <Cite ids={federal.summarySources} sources={federal.sources} />
        </p>
      </div>
      <BillReader />
    </div>
  )
}
