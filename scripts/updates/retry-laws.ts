// Later runners sometimes reach state servers that timed out on the first
// runner. Request only missing readings and only URLs in the trusted registry.
import { retryBills } from './bills'
import { readFederal, refreshFederal, retainFederal, saveFederal } from './federal'
import { federalText, type Federal, type Read } from './schedule'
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
        // A dated partial reading improves a missing or stale one, but
        // must remain in the retry queue. Keep an existing partial reading
        // if another attempt still cannot complete it.
        const improved =
          (old.status === 'stale' || old.status === 'unavailable') &&
          next.status === 'partial' &&
          next.retryable &&
          registered(source, next)
        if (
          (needsRead(next) && !improved) ||
          !next.checkedAt ||
          (old.checkedAt && old.checkedAt >= next.checkedAt)
        ) {
          console.warn('Still unavailable', code, source.title)
          continue
        }
        state.sources[index] = next
        recovered++
        console.log(improved ? 'Partial reading, still pending' : 'Recovered', code, source.title)
      }
      feed.states[code] = summarize(state.sources)
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  if (recovered) feed.checkedAt = new Date().toISOString()
  return recovered
}

export function pendingFederal(record: Federal) {
  return record.status !== 'ok' || !record.checkedAt
}

export async function retryFederal(record: Federal, read?: Read) {
  if (!pendingFederal(record)) return record
  const next = await refreshFederal(record, read)
  if (pendingFederal(next) || (record.checkedAt && next.checkedAt! <= record.checkedAt)) return record
  return next
}

// Opt-in rehearsal in a disposable checkout only. No fabricated entry,
// timestamp or failed reading can reach the public data branch.
async function interrupted(): Promise<never> {
  throw Error('Simulated federal schedule timeout')
}
async function verifyRead(url: string) {
  if (url.includes('?part=1308')) return interrupted()
  return federalText(url)
}

async function main() {
  const feed: Feed = JSON.parse(await readFile(file, 'utf8'))
  const inspect = process.argv[2] === 'inspect'
  const verify = process.env.VERIFY_FEDERAL_BACKUP === 'true'
  const previous = await readFederal()
  let federal = previous
  if (verify) {
    console.log('Controlled federal outage. All other feeds remain unchanged.')
    federal = inspect ? await refreshFederal(previous, interrupted) : retainFederal(previous)
    if (
      federal.status !== 'stale' ||
      federal.checkedAt !== previous.checkedAt ||
      federal.asOf !== previous.asOf
    )
      throw Error('An outage must preserve the previous timestamps')
  }
  const count = verify ? 0 : missing(feed)
  const initial = pendingFederal(federal)
  const [recoveredLaws, bills] = await Promise.all([
    inspect || verify ? 0 : recover(feed),
    verify ? { count: 0, remaining: 0, recovered: 0 } : retryBills(inspect),
  ])
  if (recoveredLaws) await writeFile(file, JSON.stringify(feed) + '\n')
  let federalRecovered = false
  if (!inspect && initial) {
    federal = await retryFederal(federal, verify ? verifyRead : undefined)
    federalRecovered = !pendingFederal(federal)
    if (federalRecovered) {
      if (verify && federal.source !== 'govinfo' && federal.source !== 'ecfr-title')
        throw Error('No validated backup')
      await saveFederal(federal)
    }
  }
  const remaining = (verify ? 0 : missing(feed)) + Number(pendingFederal(federal)) + bills.remaining
  const recovered = recoveredLaws + Number(federalRecovered) + bills.recovered
  if (bills.count)
    console.log(
      'Incomplete legislative indexes:',
      bills.count,
      'Improved:',
      bills.recovered,
      'Remaining:',
      bills.remaining,
    )
  console.log(
    'Missing state documents:',
    count,
    'Improved:',
    recoveredLaws,
    'Federal:',
    initial ? (federalRecovered ? 'recovered' : 'pending') : 'current',
    'Remaining:',
    remaining,
  )
  if (!inspect && remaining)
    console.warn('::warning::Some source checks are still incomplete. See the individual check dates.')
  if (process.env.GITHUB_OUTPUT)
    await appendFile(
      process.env.GITHUB_OUTPUT,
      'missing=' + remaining + '\nrecovered=' + recovered + '\n',
    )
  if (verify && remaining && process.env.GITHUB_JOB === 'last_attempt')
    throw Error('Federal backup test did not recover. No data published.')
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(String(e.message).slice(0, 250))
    process.exitCode = 1
  })
