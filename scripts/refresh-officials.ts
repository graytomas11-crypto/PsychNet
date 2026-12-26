// npx tsx scripts/refresh-officials.ts
// Open States people data (CC0) https://github.com/openstates/people
// CSV documentation https://open.pluralpolicy.com/data/legislator-csv/
import { mkdir, writeFile } from 'node:fs/promises'
import { fips, stateCsv, stateOffices } from '../lib/civic/live'

// One tree request supplies the filenames needed for live, per-office checks.
async function filenames() {
  const response = await fetch(
    'https://api.github.com/repos/openstates/people/git/trees/main?recursive=1',
    {
      redirect: 'error',
      signal: AbortSignal.timeout(45000),
    },
  )
  if (!response.ok) throw new Error('Cannot fetch Open States file index')
  const { tree, truncated } = await response.json()
  if (truncated || !Array.isArray(tree)) throw new Error('Incomplete Open States file index')
  const index = new Map<string, string>()
  for (const { path } of tree) {
    const parts = path.match(/^data\/([a-z]{2})\/legislature\/([\w-]+)-([a-f0-9-]{36})\.yml$/)
    if (parts) index.set(parts[1].toUpperCase() + ':' + parts[3], parts[2])
  }
  return index
}

async function download(state: string, index: Map<string, string>) {
  const url = stateCsv(state)
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20000) })
  const modified = response.headers.get('last-modified')
  if (!response.ok || !modified) throw new Error(`Missing ${state} roster or publication date`)
  const asOf = new Date(modified).toISOString().slice(0, 10)
  const offices = stateOffices(await response.text()).map((office) => ({
    ...office,
    slug: index.get(state + ':' + office.id.slice(-36)),
  }))
  const indexed = offices.filter((r) => r.slug)
  if (indexed.length < offices.length * 0.95)
    throw new Error('Insufficient live source coverage for ' + state)
  const ids = new Set(offices.map((r) => r.id))
  const chambers = new Set(offices.map((r) => r.chamber))
  const complete = ['DC', 'NE'].includes(state)
    ? chambers.has('legislature')
    : chambers.has('upper') && chambers.has('lower')
  if (!complete || offices.length < 10 || ids.size !== offices.length)
    throw new Error(`Check ${state} roster before updating (${offices.length} records)`)
  return { state, asOf, url, offices }
}

async function main() {
  const states = fips.filter((s) => s !== '--')
  const index = await filenames()
  const rosters = []
  // Keep concurrency low and validate every roster before replacing any file.
  for (let i = 0; i < states.length; i += 4)
    rosters.push(...(await Promise.all(states.slice(i, i + 4).map((state) => download(state, index)))))
  await mkdir('public/officials', { recursive: true })
  for (const roster of rosters) {
    await writeFile(`public/officials/${roster.state}.json`, JSON.stringify(roster) + '\n')
    console.log(roster.state, roster.asOf, roster.offices.length)
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
