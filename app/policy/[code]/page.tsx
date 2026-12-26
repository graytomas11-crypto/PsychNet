import { StateDigest } from '@/components/Updates'
import { federal, jurisdiction } from '@/lib/policy'
import { tiers } from '@/lib/tiers'
import { bills } from '@/lib/content'
import { Back, Export, ProfileText } from '@/components/Profile'
import { Cite } from '@/components/Citations'
import BillReader from '@/components/BillReader'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { Landmark } from 'lucide-react'
import states from '@/data/states.json'
export const generateStaticParams = () => [
  ...states.map((s) => ({ code: s.code.toLowerCase() })),
  { code: 'us' },
]
type Params = { params: Promise<{ code: string }> }
export async function generateMetadata({ params }: Params) {
  const profile = jurisdiction((await params).code)
  return { title: profile ? profile.name + ' psilocybin policy' : 'Policy' }
}
export default async function Policy({ params }: Params) {
  const profile = jurisdiction((await params).code)
  if (!profile) notFound()
  const { code, tier } = profile
  const bill = bills.find((b) => b.code === code)
  return (
    <div className="wrap inside">
      <Back href="/policy">Policy Tracker</Back>
      <div className="detail-layout">
        <div>
          <div className="kicker">
            <span />
            Psilocybin policy
          </div>
          <h1>{profile.name}</h1>
          <div className="flex flex-wrap items-center gap-4 mt-3">
            <span className="tier">
              <i style={{ background: tiers[tier].color }} />
              {tiers[tier].title}
            </span>
            <span className="muted text-sm">
              {tier === 'unknown' ? 'Federal review' : 'Reviewed'} {profile.reviewed}
            </span>
          </div>
          {tier === 'unknown' && <h2 className="mt-5">Federal baseline only</h2>}
          <ProfileText profile={profile} sources={profile.sources} />
        </div>
        <aside className="profile-aside">
          {tier !== 'unknown' && code !== 'US' && (
            <div className="panel text-sm">
              <Link className="text-link mb-2" href="/policy/us">
                Federal baseline →
              </Link>
              <p>
                {federal.summary}
                <Cite ids={federal.summarySources} sources={federal.sources} />
              </p>
            </div>
          )}
          <Export id={code} />
          <Link className="btn" href="/civic">
            <Landmark size={17} />
            Civic Action
          </Link>
        </aside>
      </div>
      <StateDigest code={code} expanded />
      {bill && <BillReader initial={bill.id} />}
    </div>
  )
}
