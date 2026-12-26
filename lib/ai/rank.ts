import { asset, livePages } from '../hosting'

let engine: Worker | undefined
let counter = 0
export function validOrder(order: unknown, n: number): order is number[] {
  return (
    Array.isArray(order) &&
    order.length === n &&
    new Set(order).size === n &&
    order.every((i) => Number.isInteger(i) && i >= 0 && i < n)
  )
}

// Only indices leave the model. A blocked download, lack of WebAssembly SIMD
// or an invalid response must never be presented as a model-selected answer.
export async function rank(query: string, texts: string[]): Promise<number[] | null> {
  if (!livePages || typeof Worker === 'undefined' || !texts.length || texts.length > 24) return null
  try {
    const worker = (engine ??= new Worker(asset('/ai/v1/rank.js'), {
      type: 'module',
      name: 'PsychNet TinyBERT',
    }))
    const id = ++counter
    return await new Promise<number[] | null>((resolve) => {
      const timeout = setTimeout(failed, 22000)
      function finish(value: number[] | null) {
        clearTimeout(timeout)
        worker.removeEventListener('message', receive)
        worker.removeEventListener('error', failed)
        resolve(value)
      }
      function failed() {
        if (engine === worker) {
          worker.terminate()
          engine = undefined
        }
        finish(null)
      }
      function receive(event: MessageEvent) {
        if (event.data?.id === id)
          finish(validOrder(event.data.order, texts.length) ? event.data.order : null)
      }
      worker.addEventListener('message', receive)
      worker.addEventListener('error', failed)
      worker.postMessage({ id, query, texts })
    })
  } catch {
    return null
  }
}
