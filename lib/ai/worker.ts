import { InferenceSession, Tensor, env } from 'onnxruntime-web/wasm'
import { tokenizer } from './tokens'

const directory = new URL('.', self.location.href).href
env.wasm.numThreads = 1
env.wasm.wasmPaths = { wasm: directory + 'ort-wasm-simd-threaded.wasm' }
env.logLevel = 'error'
async function loadModel() {
  const [model, vocab] = await Promise.all(
    ['tinybert.onnx', 'vocab.txt'].map(async (name) => {
      const response = await fetch(directory + name, { credentials: 'omit', redirect: 'error' })
      if (!response.ok) throw Error('Model unavailable')
      return response
    }),
  )
  const encode = tokenizer(await vocab.text())
  const session = await InferenceSession.create(await model.arrayBuffer(), {
    executionProviders: ['wasm'],
  })
  return { session, encode }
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
