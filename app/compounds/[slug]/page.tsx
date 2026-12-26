import { RelatedResearch } from '@/components/Updates'
import { compounds, profileSources } from '@/lib/content'
import { Structure } from '@/components/Explorer'
import { Save } from '@/components/Saves'
import { Back, Export, ProfileText } from '@/components/Profile'
import { notFound } from 'next/navigation'
import structures from '@/data/structures.json'
import { ArrowUpRight } from 'lucide-react'

type Params = { params: Promise<{ slug: string }> }
export const generateStaticParams = () => compounds.map((c) => ({ slug: c.slug }))
export async function generateMetadata({ params }: Params) {
  const { slug } = await params
  return { title: compounds.find((c) => c.slug === slug)?.name }
}
export default async function Compound({ params }: Params) {
  const { slug } = await params
  const p = compounds.find((c) => c.slug === slug)
  if (!p) notFound()
  const structure = structures[slug as keyof typeof structures]
  return (
    <div className="wrap inside">
      <Back href="/">Compound library</Back>
      <div className="detail-layout">
        <div>
          <div className="kicker">
            <span />
            {p.category}
          </div>
          <h1>{p.name}</h1>
          <ProfileText profile={p} sources={profileSources(p)} />
        </div>
        <aside className="profile-aside">
          <div className="panel specimen">
            <Structure {...p} />
            <a
              className="flex items-center justify-between gap-3 p-5"
              target="_blank"
              rel="noreferrer"
              href={structure.url}
            >
              <span className={slug === 'ayahuasca' ? 'text-sm font-medium' : 'text-xl font-medium'}>
                {structure.formula}
              </span>
              <span className="text-link">
                {slug === 'ayahuasca' ? 'PubMed' : 'PubChem'} <ArrowUpRight size={16} />
              </span>
            </a>
          </div>
          <Export id={p.slug} />
          <Save {...p} full />
        </aside>
      </div>
      <RelatedResearch slug={p.slug} ids={profileSources(p).map((s) => s.id)} />
    </div>
  )
}
