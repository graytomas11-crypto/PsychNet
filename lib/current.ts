'use client'
import { useEffect, useSyncExternalStore } from 'react'
import { asset, livePages } from './hosting'
import { dailyURL, feeds, newest, outdated, parseUpdates, type Snapshot } from './updates'

type Loaded = {
  data: Snapshot | null
  origin: 'loading' | 'daily' | 'bundled' | 'unavailable' | 'cached'
  busy: boolean
}
const initial: Loaded = { data: null, origin: 'loading', busy: false }
let state = initial
let lastRead = 0
let pending: Promise<Snapshot | null> | undefined
const subscribers = new Set<() => void>()
function emit(next: Loaded) {
  state = next
  subscribers.forEach((cb) => cb())
}
function subscribe(cb: () => void) {
  subscribers.add(cb)
  return () => {
    subscribers.delete(cb)
  }
}
async function json(path: string) {
  const res = await fetch(path, {
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  })
  if (!res.ok || Number(res.headers.get('content-length')) > 4_000_000) throw Error('No current feed')
  const raw = await res.text()
  if (raw.length > 4_000_000) throw Error('Invalid size')
  return JSON.parse(raw)
}
async function read() {
  emit({ ...state, busy: true })
  if (livePages) {
    try {
      const data = parseUpdates(await json(dailyURL))
      if (
        state.data &&
        (newest(data) < newest(state.data) ||
          data.federal.asOf < state.data.federal.asOf ||
          data.federal.checkedAt! < state.data.federal.checkedAt!)
      )
        throw Error('Older download')
      emit({ data, origin: 'daily', busy: false })
      return data
    } catch {
      /* Only the previously validated version may be used. */
    }
  }
  if (state.data) {
    emit({ ...state, origin: 'cached', busy: false })
    return state.data
  }
  try {
    const entries = await Promise.all(
      feeds.map(async (feed) => [feed, await json(asset('/updates/' + feed + '.json'))]),
    )
    const data = parseUpdates(Object.fromEntries(entries))
    emit({ data, origin: 'bundled', busy: false })
    return data
  } catch {
    emit({ data: null, origin: 'unavailable', busy: false })
    return null
  }
}
// One common URL for every visitor. Selections, ZIPs and queries never enter it.
export function currentData(force = false) {
  if (pending) return pending
  const federal = state.data?.federal
  const freshDaily = state.origin === 'daily' && federal?.status === 'ok' && !outdated(federal.checkedAt)
  if (!force && Date.now() - lastRead < (freshDaily ? 3600000 : 300000))
    return Promise.resolve(state.data)
  lastRead = Date.now()
  pending = read().finally(() => {
    pending = undefined
  })
  return pending
}
export function useCurrent() {
  const s = useSyncExternalStore(
    subscribe,
    () => state,
    () => initial,
  )
  useEffect(() => {
    function check() {
      if (document.visibilityState === 'visible') void currentData()
    }
    void currentData()
    const t = setInterval(check, 300000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return s
}
