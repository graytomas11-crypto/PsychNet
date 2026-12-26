import { buildAI } from './ai'
import { spawnSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { briefData, makeBrief } from '../lib/brief'
import states from '../data/states.json'
import compounds from '../data/compounds.json'

async function main() {
  const live = process.argv[2] === '--live'
  const base = process.argv[live ? 3 : 2] || '/PsychNet'
  if (!/^\/[A-Za-z0-9_-]+$/.test(base))
    throw new Error('Supply the repository name with one leading slash.')
  const build = spawnSync(process.execPath, [resolve('node_modules/next/dist/bin/next'), 'build'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      NEXT_PUBLIC_PAGES_BASE: base,
      NEXT_PUBLIC_PSYCHNET_LIVE: live ? '1' : '0',
      NEXT_TELEMETRY_DISABLED: '1',
      LLM_BASE_URL: '',
      LLM_MODEL: '',
      LLM_API_KEY: '',
      OPENSTATES_API_KEY: '',
      LEGISCAN_API_KEY: '',
    },
  })
  if (build.status !== 0) throw new Error('Static export failed.')
  if (live) await buildAI()
  await mkdir('out/facts', { recursive: true })
  const keys = [...compounds.map((c) => c.slug), ...states.map((s) => s.code), 'US']
  for (const id of keys) {
    const data = briefData(id)
    if (!data) throw new Error('Unknown profile ' + id)
    await writeFile('out/facts/PsychNet-' + id + '.pdf', await makeBrief(data))
  }
  await writeFile('out/.nojekyll', '')
  console.log('Static site ready at out/ for ' + base + '/ with ' + keys.length + ' one-page PDFs.')
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
