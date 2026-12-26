import { pagesBase, asset } from '@/lib/hosting'
import { Download, ArrowLeft } from 'lucide-react'
import Link from 'next/link'
import { Cite, ReferenceList } from './Citations'
import type { Profile, Source } from '@/lib/types'

export function Back({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link className="text-link mb-8" href={href}>
      <ArrowLeft size={17} />
      {children}
    </Link>
  )
}
export function Export({ id }: { id: string }) {
  return (
    <a
      download
      className="btn btn-primary"
      href={pagesBase ? asset('/facts/PsychNet-' + id + '.pdf') : '/api/facts/' + id}
    >
      <Download size={17} />
      Export 1-Page Fact Sheet
    </a>
  )
}
export function ProfileText({ profile: p, sources }: { profile: Profile; sources: Source[] }) {
  return (
    <article className="profile">
      <p className="intro">
        {p.summary}
        <Cite ids={p.summarySources} sources={sources} />
      </p>
      {p.sections.map((s) => (
        <section key={s.title}>
          <h2>{s.title}</h2>
          {s.claims.map((c) => (
            <p key={c.text}>
              {c.text}
              <Cite ids={c.sources} sources={sources} />
            </p>
          ))}
        </section>
      ))}
      <section>
        <h2>Sources</h2>
        <ReferenceList sources={sources} />
      </section>
    </article>
  )
}
