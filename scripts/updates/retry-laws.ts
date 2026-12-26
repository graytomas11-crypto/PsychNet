// Later runners sometimes reach state servers that timed out on the first
// runner. Request only missing readings and only URLs in the trusted registry.
import { appendFile, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import statutes from '../../data/statutes.json'
import {
  checkEdition,
  readGuide,
  summarize,
  registered,
  registeredEditions,
  type Source,
  type Feed,
} from './laws'

const registry: Record<string, Source[]> = statutes
const file = 'public/updates/laws.json'
type Page = Feed['states'][string]['sources'][number]
function needsRead(page: Page) {
  return (
    Boolean(page.retryable) ||
    !page.checkedAt ||
    page.status === 'stale' ||
    page.status === 'unavailable'
  )
}
function pendingCheck(p: Page) {
  return needsRead(p) || Boolean(p.guide && needsRead(p.guide))
}
function missing(feed: Feed) {
  return Object.values(feed.states)
    .flatMap((state) => state.sources)
    .filter(pendingCheck).length
}

export async function recover(feed: Feed, read = checkEdition) {
  const pending = Object.entries(feed.states).filter(([, state]) => state.sources.some(pendingCheck))
  let recovered = 0
  async function worker() {
    while (pending.length) {
      const [code, state] = pending.shift()!
      const sources = registry[code]
      if (!sources || state.sources.length !== sources.length)
        throw Error('Registry changed for ' + code)
      for (const [index, old] of state.sources.entries()) {
        if (!pendingCheck(old)) continue
        const source = sources[index]
        const known = registeredEditions(source).some((s) => registered(s, old))
        if (!known) throw Error('Unexpected registration for ' + code)
        if (!needsRead(old) && old.guide) {
          const next = await readGuide(source, old.guide)
          if (
            !needsRead(next) &&
            next.checkedAt &&
            (!old.guide.checkedAt || old.guide.checkedAt < next.checkedAt)
          ) {
            old.guide = next
            recovered++
          }
          continue
        }
        // A recovery must not overwrite a successful guide check.
        const next = await read(
          old.guide && !needsRead(old.guide) ? { ...source, guide: undefined } : source,
          [old],
        )
        if (old.guide && !needsRead(old.guide)) next.guide = old.guide
        if (needsRead(next) || !next.checkedAt || (old.checkedAt && old.checkedAt >= next.checkedAt)) {
          console.warn('Still unavailable', code, source.title)
          continue
        }
        state.sources[index] = next
        recovered++
        console.log('Recovered', code, source.title)
      }
      feed.states[code] = summarize(state.sources)
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  if (recovered) feed.checkedAt = new Date().toISOString()
  return recovered
}

async function main() {
  const feed: Feed = JSON.parse(await readFile(file, 'utf8'))
  const count = missing(feed)
  const inspect = process.argv[2] === 'inspect'
  const recovered = inspect ? 0 : await recover(feed)
  const remaining = missing(feed)
  if (recovered) await writeFile(file, JSON.stringify(feed) + '\n')
  console.log('Missing law documents:', count, 'Recovered:', recovered, 'Remaining:', remaining)
  if (!inspect && remaining)
    console.warn(
      '::warning::Some state documents are still unavailable. See the individual check dates.',
    )
  if (process.env.GITHUB_OUTPUT)
    await appendFile(
      process.env.GITHUB_OUTPUT,
      'missing=' + remaining + '\nrecovered=' + recovered + '\n',
    )
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(String(e.message).slice(0, 250))
    process.exitCode = 1
  })
