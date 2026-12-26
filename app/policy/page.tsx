import { Activity } from 'lucide-react'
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
      <h1>U.S. policy tracker</h1>
      <p className="lead">
        Track source documents and legislation across all 50 states and 10 compounds. The map shows
        separately reviewed psilocybin profiles for {policies.length - 1} states and the federal
        baseline.
      </p>
      <div className="watch-links policy-live-links">
        <Activity aria-hidden size={17} />
        <Link href="/updates/?view=laws">Browse state law sources</Link>
        <Link href="/updates/?view=bills&status=active">Potentially active bills</Link>
      </div>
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
