'use client'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Cloud, LoaderCircle } from 'lucide-react'
import {
  restoreGenerator,
  setHosted,
  cancelGeneration,
  getState,
  subscribe,
  getServerState,
} from '@/lib/ai/generator'
import { livePages, asset } from '@/lib/hosting'
const oldKey = 'psychnet.qwen.v1'

export default function ModelControl() {
  const phase = useSyncExternalStore(subscribe, getState, getServerState)
  const [legacy, setLegacy] = useState(false)
  useEffect(() => {
    if (!livePages) return
    restoreGenerator()
    try {
      if (localStorage.getItem(oldKey))
        void navigator.storage
          ?.getDirectory?.()
          .then((dir) => dir.getFileHandle(oldKey))
          .then(() => setLegacy(true))
          .catch(() => {})
    } catch {}
  }, [])
  async function clearOld() {
    try {
      await (await navigator.storage.getDirectory()).removeEntry(oldKey)
      localStorage.removeItem(oldKey)
      setLegacy(false)
    } catch {
      /* retain retry button */
    }
  }
  if (!livePages) return null
  return (
    <div className="model-control" data-phase={phase}>
      {phase === 'writing' ? (
        <>
          <LoaderCircle size={14} className="animate-spin" aria-hidden />
          <span role="status">AI Horde is writing…</span>
          <button type="button" onClick={cancelGeneration}>
            Use local results
          </button>
        </>
      ) : (
        <>
          <button
            className="model-on"
            type="button"
            aria-pressed={phase !== 'off'}
            onClick={() => setHosted(phase === 'off')}
          >
            <Cloud size={15} aria-hidden />
            Hosted AI {phase === 'off' ? 'off' : 'on'}
          </button>
          <span>
            {phase === 'off'
              ? 'Local results only'
              : phase === 'error'
                ? 'Local results · AI retries next time'
                : 'AI Horde volunteers · Over 13'}
          </span>
          <a href={asset('/sources/#ai')} className="underline">
            AI &amp; privacy
          </a>
        </>
      )}
      {legacy && (
        <button type="button" onClick={clearOld}>
          Remove old 429 MB model
        </button>
      )}
    </div>
  )
}
