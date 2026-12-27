'use client'
import { useEffect, useSyncExternalStore } from 'react'
import { asset, livePages } from './hosting'
import { dailyURL, feeds, parseUpdates, type Snapshot } from './updates'
import { movesBackward, sourceIssues } from './source-health'

type Loaded = {
  observedAt: number
  data: Snapshot | null
  origin: 'loading' | 'daily' | 'bundled' | 'unavailable' | 'cached'
  busy: boolean
}
const initial: Loaded = { observedAt: 0, data: null, origin: 'loading', busy: false }
let state = initial
let lastRead = 0
let pending: Promise<Snapshot | null> | undefined
const subscribers = new Set<() => void>()
function emit(next: Omit<Loaded, 'observedAt'>) {
  state = { ...next, observedAt: Date.now() }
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
      if (state.data && movesBackward(data, state.data)) throw Error('Older download')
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
  const freshDaily = state.origin === 'daily' && state.data && !sourceIssues(state.data).length
  if (!force && Date.now() - lastRead < (freshDaily ? 3600000 : 300000))
    return Promise.resolve(state.data)
  lastRead = Date.now()
  pending = read().finally(() => {
    pending = undefined
  })
  return pending
}
// One timer per open tab even when a page displays several source panels.
let consumers = 0
let timer: ReturnType<typeof setInterval>
function check() {
  if (document.visibilityState === 'visible') void currentData()
}
function reconnect() {
  if (livePages && document.visibilityState === 'visible') void currentData(true)
}
function monitor() {
  if (++consumers === 1) {
    void currentData()
    timer = setInterval(check, 300000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', reconnect)
  }
  return () => {
    if (--consumers === 0) {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', reconnect)
    }
  }
}
export function useCurrent() {
  const s = useSyncExternalStore(
    subscribe,
    () => state,
    () => initial,
  )
  useEffect(monitor, [])
  return s
}
