'use client'
import { useEffect, useSyncExternalStore } from 'react'
import { Cpu, LoaderCircle, X, Check } from 'lucide-react'
import {
  enableGenerator,
  restoreGenerator,
  cancelGeneration,
  getState,
  subscribe,
  getServerState,
  removeGenerator,
} from '@/lib/ai/generator'
import { livePages } from '@/lib/hosting'

export default function ModelControl() {
  const { phase, percent, cached } = useSyncExternalStore(subscribe, getState, getServerState)
  useEffect(() => {
    void restoreGenerator()
  }, [])
  if (!livePages) return null
  const writing = phase === 'writing'
  const loading = phase === 'loading'
  return (
    <div className="model-control" data-phase={phase}>
      {writing || loading ? (
        <>
          <LoaderCircle size={14} className="animate-spin" aria-hidden />
          <span role="status">
            {writing
              ? 'Qwen is writing…'
              : percent === 100
                ? 'Starting Qwen…'
                : (cached ? 'Checking Qwen' : 'Downloading Qwen') + ' · ' + percent + '%'}
          </span>
          <button
            type="button"
            onClick={cancelGeneration}
            aria-label={writing ? 'Cancel generation' : 'Cancel model download'}
          >
            <X size={15} />
          </button>
        </>
      ) : phase === 'ready' ? (
        <>
          <Check size={15} />
          <span role="status">Qwen2.5 · {cached ? 'On device' : 'This session'}</span>
          <button type="button" onClick={() => void removeGenerator()}>
            Remove model
          </button>
        </>
      ) : (
        <>
          <button type="button" className="model-on" onClick={() => void enableGenerator()}>
            <Cpu size={15} />
            {phase === 'error' ? 'Retry generative AI' : 'Enable generative AI'}
          </button>
          <span>
            {phase === 'error'
              ? 'Model unavailable. Basic mode is still available.'
              : '429 MB model · Runs locally'}
          </span>
          {phase === 'error' && (
            <button type="button" onClick={() => void removeGenerator()}>
              Reset
            </button>
          )}
        </>
      )}
    </div>
  )
}
