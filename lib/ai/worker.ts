import { InferenceSession, Tensor, env } from 'onnxruntime-web/wasm'
import { modelFile } from './model-files'
import { tokenizer } from './tokens'

const directory = new URL('.', self.location.href).href
env.wasm.numThreads = 1
env.logLevel = 'error'
async function loadModel() {
  // Fetch concurrently only after a supported local request. Keep the
  // parent worker's existing 22-second ceiling, including inference.
  const downloads = new AbortController()
  try {
    const [model, vocab, wasm] = await Promise.all([
      modelFile(directory, 'tinybert.onnx', downloads.signal),
      modelFile(directory, 'vocab.txt', downloads.signal),
      modelFile(directory, 'ort-wasm-simd-threaded.wasm', downloads.signal),
    ])
    const encode = tokenizer(new TextDecoder().decode(vocab))
    env.wasm.wasmBinary = wasm
    const session = await InferenceSession.create(model, { executionProviders: ['wasm'] })
    return { session, encode }
  } finally {
    downloads.abort()
    delete env.wasm.wasmBinary
  }
}
let ready: ReturnType<typeof loadModel> | undefined
self.onmessage = async ({ data }: { data: { id: number; query: string; texts: string[] } }) => {
  const { id, query, texts } = data
  try {
    const { session, encode } = await (ready ??= loadModel())
    const scores: number[] = []
    for (let i = 0; i < texts.length; i += 4) {
      const { inputs, shape } = encode(query, texts.slice(i, i + 4))
      const feeds = Object.fromEntries(
        Object.entries(inputs).map(([key, values]) => [key, new Tensor('int64', values, shape)]),
      )
      const outputs = await session.run(feeds)
      const logits = outputs[session.outputNames[0]].data
      if (
        !(logits instanceof Float32Array) ||
        logits.length !== shape[0] ||
        !logits.every(Number.isFinite)
      )
        throw Error('Invalid model output')
      scores.push(...logits)
    }
    self.postMessage({ id, order: scores.map((_, idx) => idx).sort((a, b) => scores[b] - scores[a]) })
  } catch {
    ready = undefined
    self.postMessage({ id, order: null })
  }
}
