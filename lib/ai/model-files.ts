import { retryDelay } from '../public-read'

// Only the three pinned files shipped by this release can reach the ranker.
// The same manifest protects the export and the worker's downloaded bytes.
export const modelFiles = {
  'tinybert.onnx': {
    size: 4518071,
    digest: '7497b40504d425ef6482693039690106dca4f1f8d88fb5c4aedd63e73ed6ef68',
  },
  'vocab.txt': {
    size: 231508,
    digest: '07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3',
  },
  'ort-wasm-simd-threaded.wasm': {
    size: 14848852,
    digest: '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d',
  },
} as const
type ModelFile = keyof typeof modelFiles
class InvalidAsset extends Error {}

async function checkedBytes(response: Response, name: ModelFile) {
  if (!response.body) throw new InvalidAsset()
  const reader = response.body.getReader()
  const { size, digest } = modelFiles[name]
  const bytes = new Uint8Array(size)
  let offset = 0
  for (;;) {
    const part = await reader.read()
    if (part.done) break
    if (offset + part.value.byteLength > size) {
      await reader.cancel().catch(() => {})
      throw new InvalidAsset()
    }
    bytes.set(part.value, offset)
    offset += part.value.byteLength
  }
  if (offset !== size) throw new InvalidAsset()
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  const actual = Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
  if (actual !== digest) throw new InvalidAsset()
  return bytes.buffer
}

export async function modelFile(
  directory: string,
  name: ModelFile,
  signal: AbortSignal,
  wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms)),
) {
  if (!Object.hasOwn(modelFiles, name)) throw new InvalidAsset()
  const url = new URL(name, directory).href
  for (let attempt = 0; attempt < 2; attempt++) {
    signal.throwIfAborted()
    let delay = 300
    try {
      const response = await fetch(url, {
        method: 'GET',
        credentials: 'omit',
        mode: 'same-origin',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal,
      })
      if (!response.redirected && response.status === 200) return await checkedBytes(response, name)
      await response.body?.cancel().catch(() => {})
      const next = retryDelay(response)
      if (response.redirected || next === null || !Number.isFinite(next) || next > 2500)
        throw new InvalidAsset()
      delay = next
    } catch (error) {
      if (error instanceof InvalidAsset || signal.aborted) throw error
      // A network reset can happen while streaming a 200 response too.
    }
    if (!attempt) await wait(delay)
  }
  throw Error('Model unavailable')
}
