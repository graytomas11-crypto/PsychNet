'use client'
import { asset } from '@/lib/hosting'
import { useId, useState } from 'react'
import { ArrowUpRight, ChevronDown, LayoutGrid, List, SlidersHorizontal, Bookmark } from 'lucide-react'
import Link from 'next/link'
import Image from 'next/image'
import { Save, useSaves } from './Saves'

export type Entry = { slug: string; name: string; category: string }
export function Structure({ slug, name }: { slug: string; name: string }) {
  return (
    <div className="structure">
      <Image
        unoptimized
        width={240}
        height={120}
        alt={
          slug === 'ayahuasca' ? 'Botanical illustration of a vine' : 'Molecular structure of ' + name
        }
        src={asset('/structures/' + slug + '.svg')}
      />
    </div>
  )
}
export default function Explorer({
  entries,
  savedOnly = false,
}: {
  entries: Entry[]
  savedOnly?: boolean
}) {
  const [layout, setLayout] = useState('grid')
  const [category, setCategory] = useState('')
  const saved = useSaves()
  const id = useId()
  const all = entries.filter((e) => !savedOnly || saved.includes(e.slug))
  const filtered = all.filter((e) => !category || e.category === category)
  return (
    <section className="wrap library" aria-labelledby={id}>
      <div className="toolbar">
        <h2 id={id}>
          {savedOnly ? 'Saved compounds' : 'Compound library'}{' '}
          <span className="count">{filtered.length}</span>
        </h2>
        <div className="controls">
          <label className="class-filter">
            <SlidersHorizontal size={16} />
            {category || 'All classes'}
            <ChevronDown size={15} />
            <select
              value={category}
              aria-label="Compound class"
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">All classes</option>
              {[...new Set(entries.map((e) => e.category))].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <div className="view-mode">
            <button
              aria-label="Grid view"
              aria-pressed={layout === 'grid'}
              onClick={() => setLayout('grid')}
            >
              <LayoutGrid size={17} />
            </button>
            <button
              aria-label="List view"
              aria-pressed={layout === 'list'}
              onClick={() => setLayout('list')}
            >
              <List size={19} />
            </button>
          </div>
        </div>
      </div>
      {savedOnly && <p className="muted mb-6">Bookmarks are stored in this browser.</p>}
      <div className={'cards ' + (layout === 'list' ? 'rows' : '')}>
        {filtered.map((e) => (
          <article className="compound" key={e.slug}>
            <Link className="compound-link" href={'/compounds/' + e.slug}>
              <span className="plate-index" aria-hidden>
                {String(entries.indexOf(e) + 1).padStart(2, '0')}
              </span>
              <Structure {...e} />
              <div className="card-copy">
                <h3>
                  {e.name}
                  <ArrowUpRight size={19} strokeWidth={1.7} />
                </h3>
                <span>{e.category}</span>
              </div>
            </Link>
            <Save {...e} />
          </article>
        ))}
      </div>
      {!filtered.length && (
        <div className="panel text-center p-10">
          <Bookmark className="mx-auto mb-4" />
          {category ? (
            <button className="btn" onClick={() => setCategory('')}>
              Show all classes
            </button>
          ) : (
            <>
              <h3>No saved compounds yet</h3>
              <p className="my-3">Use the bookmark on any compound to save it here.</p>
              <Link className="btn btn-primary" href="/">
                Browse compounds
              </Link>
            </>
          )}
        </div>
      )}
    </section>
  )
}
