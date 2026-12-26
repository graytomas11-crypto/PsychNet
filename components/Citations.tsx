import { ArrowUpRight } from 'lucide-react'
import type { Source } from '@/lib/types'
export function Cite({ ids, sources }: { ids: string[]; sources: Source[] }) {
  return (
    <>
      {ids.map((id) => {
        const i = sources.findIndex((s) => s.id === id)
        if (i < 0) throw new Error('Missing citation ' + id)
        const s = sources[i]
        return (
          <a
            key={id}
            className="cite"
            href={s.url}
            title={s.title}
            aria-label={'[' + (i + 1) + '] Source, ' + s.title}
            target="_blank"
            rel="noreferrer"
          >
            [{i + 1}]
          </a>
        )
      })}
    </>
  )
}
export function ReferenceList({ sources }: { sources: Source[] }) {
  return (
    <ol className="references">
      {sources.map((s, i) => (
        <li key={s.id}>
          <a href={s.url} rel="noreferrer" target="_blank">
            <span className="text-emerald-800">[{i + 1}]</span>
            <span className="flex-1">{s.title}</span>
            <ArrowUpRight size={16} />
          </a>
        </li>
      ))}
    </ol>
  )
}
