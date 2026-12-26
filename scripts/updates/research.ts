import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { setTimeout as pause } from 'node:timers/promises'
import compounds from '../../data/compounds.json'
import studies from '../../data/studies.json'
import { readRecords, refreshResearch, pmid, type ResearchFeed } from './research-feed'

const path = 'public/updates/research.json'
async function fetchRecords(query: string, limit: number) {
  const api = new URL('https://www.ebi.ac.uk/europepmc/webservices/rest/search')
  api.search = new URLSearchParams({
    query,
    resultType: 'core',
    pageSize: String(limit),
    format: 'json',
  }).toString()
  for (let attempt = 0; attempt < 2; attempt++) {
    await pause(attempt ? 3000 : 400)
    try {
      const r = await fetch(api, {
        // Eleven serial queries with one retry each fit the five-minute workflow limit.
        signal: AbortSignal.timeout(10000),
        redirect: 'error',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'PsychNet/2.0 (https://github.com/graytomas11-crypto/PsychNet)',
        },
      })
      if (!r.ok) throw Error('Europe PMC HTTP ' + r.status)
      return readRecords(await r.json(), limit)
    } catch {
      if (attempt) throw Error('Europe PMC unavailable or incomplete')
    }
  }
  throw Error('No response')
}
async function main() {
  await mkdir('public/updates', { recursive: true })
  const prior = await readFile(path, 'utf8').catch((e) => {
    if (e.code !== 'ENOENT') throw e
    return ''
  })
  const previous: ResearchFeed | undefined = prior ? JSON.parse(prior) : undefined
  const next = await refreshResearch(
    compounds.map((c) => c.slug),
    studies.map((s) => s.id).filter((id) => pmid.test(id)),
    new Date().toISOString(),
    fetchRecords,
    previous,
  )
  let successes = 0
  for (const [slug, group] of Object.entries(next.compounds)) {
    if (group.status === 'ok') successes++
    console.log(slug, group.status, group.items.length, group.items[0]?.date ?? '')
  }
  console.log(
    'PubMed notice checks',
    next.audit.status,
    next.audit.checked,
    'of',
    next.audit.total,
    'with',
    next.audit.notices.length,
    'flags',
  )
  await writeFile(path + '.tmp', JSON.stringify(next, null, 2) + '\n')
  await rename(path + '.tmp', path)
  if (!successes) process.exitCode = 1
}
main().catch(() => {
  console.error('Research refresh failed. No new metadata was published.')
  process.exitCode = 1
})
