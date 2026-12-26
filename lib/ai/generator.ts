// The runtime and model are loaded only after a visitor opts in. No prompts
// enter the download path, cache, page URL, application logs or analytics.
import type { Wllama } from '@wllama/wllama'
import { asset, livePages } from '../hosting'
import { safetyPrompt, unsafe } from '../safety'

export const url =
  'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_0.gguf'
const length = 428730208
const digest = '7671c0c304e6ce5a7fc577bcb12aba01e2c155cc2efd29b2213c95b18edaf6ed'
const key = 'psychnet.qwen.v1'
type Status = 'off' | 'loading' | 'ready' | 'writing' | 'error'
const initial = { phase: 'off' as Status, percent: 0, cached: false }
let state = initial
const listeners = new Set<() => void>()
let engine: Wllama | undefined, download: AbortController | undefined
let current: AbortController | undefined
let attemptedRestore = false
export const getState = () => state
export const getServerState = () => initial
export function subscribe(callback: () => void) {
  listeners.add(callback)
  return () => {
    listeners.delete(callback)
  }
}
function publish(phase: Status, percent = 0, cached = state.cached) {
  state = { phase, percent, cached }
  listeners.forEach((cb) => cb())
}
const noop = () => {}
async function getFile(
  cache: FileSystemDirectoryHandle | undefined,
  controller: AbortController,
  restore: boolean,
) {
  const stored = await cache
    ?.getFileHandle(key)
    .then((h) => h.getFile())
    .catch(() => undefined)
  if (!stored && restore) return
  const { sha256 } = await import('@noble/hashes/sha2.js')
  const hash = sha256.create()
  const response = stored
    ? new Response(stored)
    : await fetch(url, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
        cache: 'no-store',
      })
  if (!response.ok || !response.body) throw Error('Download unavailable')
  const reader = response.body.getReader()
  const blobs: Blob[] = []
  let read = 0
  try {
    while (true) {
      controller.signal.throwIfAborted()
      const { value, done } = await reader.read()
      if (done) break
      read += value.byteLength
      if (read > length) throw Error('Wrong file size')
      hash.update(value)
      if (!stored) blobs.push(new Blob([value as Uint8Array<ArrayBuffer>]))
      const progress = Math.floor((100 * read) / length)
      if (progress !== state.percent) publish('loading', progress, !!stored)
    }
  } finally {
    await reader.cancel().catch(noop)
  }
  if (
    read !== length ||
    Array.from(hash.digest(), (byte) => byte.toString(16).padStart(2, '0')).join('') !== digest
  ) {
    await cache?.removeEntry(key).catch(noop)
    throw Error('Model integrity check failed')
  }
  const file = stored ?? new Blob(blobs)
  let saved = !!stored
  if (cache && !stored) {
    try {
      const handle = await cache.getFileHandle(key, { create: true })
      const stream = await handle.createWritable()
      await file.stream().pipeTo(stream, { signal: controller.signal })
      saved = true
    } catch {
      /* Session-only if storage is full. */
    }
  }
  return { file, saved }
}

export async function restoreGenerator() {
  if (!livePages || attemptedRestore) return
  attemptedRestore = true
  try {
    if (localStorage.getItem(key) === 'enabled') await enableGenerator(true)
  } catch {
    /* Storage is optional. */
  }
}

export async function enableGenerator(restore = false) {
  if (!livePages || !['off', 'error'].includes(state.phase)) return
  const controller = (download = new AbortController())
  const timer = setTimeout(() => controller.abort(), 480000)
  let instance: Wllama | undefined
  publish('loading', 0, restore)
  try {
    let cache: FileSystemDirectoryHandle | undefined
    try {
      cache = await navigator.storage.getDirectory()
    } catch {
      /* Session-only in private browsing. */
    }
    const data = await getFile(cache, controller, restore)
    if (!data) {
      publish('off', 0, false)
      return
    }
    controller.signal.throwIfAborted()
    const { Wllama } = await import('@wllama/wllama')
    instance = new Wllama(
      { default: new URL(asset('/ai/v2/wllama.wasm'), location.origin).href },
      {
        suppressNativeLog: true,
        logger: { debug: noop, log: noop, warn: noop, error: noop },
      },
    )
    instance.setCompat(null)
    await instance.loadModel([data.file], {
      n_ctx: 2048,
      n_threads: 1,
      n_gpu_layers: 0,
      n_parallel: 1,
      warmup: false,
    })
    controller.signal.throwIfAborted()
    engine = instance
    if (data.saved)
      try {
        localStorage.setItem(key, 'enabled')
      } catch {}
    publish('ready', 100, data.saved)
  } catch {
    await instance?.exit().catch(noop)
    publish(controller.signal.aborted ? 'off' : 'error', 0, false)
  } finally {
    clearTimeout(timer)
    download = undefined
  }
}

export function cancelGeneration() {
  current?.abort()
  download?.abort()
}
export async function removeGenerator() {
  if (state.phase !== 'ready' && state.phase !== 'error') return
  const retiring = engine
  engine = undefined
  try {
    localStorage.removeItem(key)
  } catch {}
  publish('off', 0, false)
  try {
    await (await navigator.storage.getDirectory()).removeEntry(key)
  } catch {}
  await retiring?.exit().catch(noop)
}

export function enabled() {
  return livePages && state.phase === 'ready' && !!engine
}

export const modelName = 'Qwen2.5 · Generated on device'
export type Generate = (
  system: string,
  payload: string,
  grammar: string,
  maxTokens: number,
) => Promise<string | null>
export const generate: Generate = async (system, payload, grammar, maxTokens) => {
  if (
    !enabled() ||
    !engine ||
    !grammar ||
    payload.length > 4500 ||
    !Number.isInteger(maxTokens) ||
    maxTokens < 1 ||
    maxTokens > 360
  )
    return null
  const controller = (current = new AbortController())
  const timeout = setTimeout(() => controller.abort(), 100000)
  publish('writing', 100)
  try {
    const response = await engine.createChatCompletion({
      messages: [
        { role: 'system', content: safetyPrompt + '\n' + system },
        { role: 'user', content: payload.replaceAll('<', '＜').replaceAll('>', '＞') },
      ],
      temperature: 0.25,
      top_p: 0.92,
      cache_prompt: true,
      grammar,
      max_tokens: maxTokens,
      abortSignal: controller.signal,
    })
    const choice = response.choices[0]
    const output = choice?.message.content?.trim()
    if (
      controller.signal.aborted ||
      !output ||
      !response.usage?.completion_tokens ||
      choice.finish_reason !== 'stop' ||
      /REFUSE|https?:|www\.|<\||@/i.test(output) ||
      unsafe(output)
    )
      return null
    return output
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
    current = undefined
    publish('ready', 100)
  }
}
