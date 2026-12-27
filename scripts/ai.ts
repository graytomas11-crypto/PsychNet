import { modelFiles } from '../lib/ai/model-files'
import { build } from 'esbuild'
import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

export async function buildAI(root = 'out') {
  const dest = root + '/ai/v1'
  await mkdir(dest, { recursive: true })
  for (const [file, { size, digest }] of Object.entries(modelFiles)) {
    const src = (file.endsWith('.wasm') ? 'node_modules/onnxruntime-web/dist/' : 'data/ai/') + file
    const bytes = await readFile(src)
    if (bytes.byteLength !== size || createHash('sha256').update(bytes).digest('hex') !== digest)
      throw Error('Model asset mismatch: ' + file)
    await copyFile(src, dest + '/' + file)
  }
  await copyFile('data/ai/LICENSE', dest + '/LICENSE.txt')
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
