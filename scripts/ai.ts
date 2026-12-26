import { build } from 'esbuild'
import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

export async function buildAI(root = 'out') {
  await mkdir(root + '/ai/v2', { recursive: true })
  await copyFile('node_modules/@wllama/wllama/esm/wasm/wllama.wasm', root + '/ai/v2/wllama.wasm')
  await copyFile('node_modules/@wllama/wllama/LICENCE', root + '/ai/v2/LICENSE.txt')
  const dest = root + '/ai/v1'
  await mkdir(dest, { recursive: true })
  for (const [file, hash] of Object.entries({
    'tinybert.onnx': '7497b40504d425ef6482693039690106dca4f1f8d88fb5c4aedd63e73ed6ef68',
    'vocab.txt': '07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3',
  })) {
    if (
      createHash('sha256')
        .update(await readFile('data/ai/' + file))
        .digest('hex') !== hash
    )
      throw Error('Model asset mismatch: ' + file)
    await copyFile('data/ai/' + file, dest + '/' + file)
  }
  await copyFile('data/ai/LICENSE', dest + '/LICENSE.txt')
  await copyFile(
    'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm',
    dest + '/ort-wasm-simd-threaded.wasm',
  )
  await build({
    entryPoints: ['lib/ai/worker.ts'],
    outfile: dest + '/rank.js',
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    minify: true,
  })
}
