'use client'
import { useSyncExternalStore } from 'react'
import { Bookmark } from 'lucide-react'

const key = 'psychnet:library'
function subscribe(fn: () => void) {
  window.addEventListener('storage', fn)
  window.addEventListener('bookmarks', fn)
  return () => {
    window.removeEventListener('storage', fn)
    window.removeEventListener('bookmarks', fn)
  }
}
function read() {
  try {
    return localStorage.getItem(key) || ''
  } catch {
    return ''
  }
}
export function useSaves() {
  const raw = useSyncExternalStore(subscribe, read, () => '')
  return raw.split(',').filter(Boolean)
}
export function Save({ slug, name, full = false }: { slug: string; name: string; full?: boolean }) {
  const saved = useSaves()
  const active = saved.includes(slug)
  function toggle() {
    const list = active ? saved.filter((id) => id !== slug) : [...saved, slug]
    try {
      localStorage.setItem(key, list.join(','))
      window.dispatchEvent(new Event('bookmarks'))
    } catch {
      alert('Enable local storage to save profiles on this device.')
    }
  }
  return (
    <button
      className={full ? 'btn' : 'bookmark'}
      aria-label={(full && active ? 'Saved ' : 'Save ') + name}
      aria-pressed={active}
      title={active ? 'Remove from saved' : 'Save ' + name}
      onClick={toggle}
    >
      <Bookmark size={full ? 18 : 17} fill={active ? 'currentColor' : 'none'} />
      {full && (active ? 'Saved' : 'Save')}
    </button>
  )
}
