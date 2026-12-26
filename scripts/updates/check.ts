import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { feeds, parseUpdates, type Snapshot } from '../../lib/updates'

export async function bundled() {
  return Object.fromEntries(
    await Promise.all(
      feeds.map(async (name) => [
        name,
        JSON.parse(await readFile('public/updates/' + name + '.json', 'utf8')),
      ]),
    ),
  )
}
function validateVolume(d: Snapshot) {
  if (
    !Object.values(d.bills.states).some((state) => state.items.length) ||
    !Object.values(d.laws.states).some((state) => state.sources.some((s) => !!s.checkedAt)) ||
    !Object.values(d.research.compounds).every((c) => c.items.length) ||
    !Object.keys(d.federal.compounds).length
  )
    throw Error('Empty feed. No publication.')
}
export async function validateData(raw: unknown) {
  const d = parseUpdates(raw)
  validateVolume(d)
  const size = Buffer.byteLength(JSON.stringify(raw))
  if (size > 4000000) throw Error('Refusing oversized data')
  console.log(
    'Validated',
    Object.keys(d.laws.states).length,
    'law collections,',
    Object.keys(d.bills.states).length,
    'legislatures,',
    Object.keys(d.research.compounds).length,
    'research feeds,',
    size,
    'bytes.',
  )
  return d
}

async function run() {
  // Only trusted source code on main executes. Previous data is parsed as JSON.
  const [op, file] = process.argv.slice(2)
  if (op === 'restore') {
    const raw = JSON.parse(await readFile(file, 'utf8'))
    await validateData(raw)
    for (const name of feeds)
      await writeFile('public/updates/' + name + '.json', JSON.stringify(raw[name]) + '\n')
    return
  }
  const raw = await bundled()
  const d = await validateData(raw)
  if (op === 'publish') {
    const previous = parseUpdates(JSON.parse(await readFile(file, 'utf8')))
    if (d.federal.asOf < previous.federal.asOf) throw Error('Federal edition regression')
    const keys = feeds.filter(
      (name) => Date.parse(d[name].checkedAt!) > Date.parse(previous[name].checkedAt!),
    )
    if (!keys.length) throw Error('No new data. Previous snapshot retained.')
    for (const name of feeds)
      if (Date.parse(d[name].checkedAt!) < Date.parse(previous[name].checkedAt!))
        throw Error('Date regression for ' + name)
    const checks = Object.values(d.laws.states).flatMap((s) => s.sources)
    const missing = checks.filter((s) => s.status !== 'ok').length
    const warnings = Object.values(d.bills.states).filter((s) => s.status !== 'ok').length
    console.log(
      'Updated collections:',
      keys.join(', '),
      '| State sources needing review:',
      missing,
      'of',
      checks.length,
      '| Legislative sources needing review:',
      warnings,
    )
    console.log(
      'Research notices:',
      d.research.audit.notices.length,
      '| Federal schedules through',
      d.federal.asOf,
    )
  }
  if (file) await writeFile(file, JSON.stringify(raw) + '\n')
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  run().catch((e) => {
    console.error(String(e.message).slice(0, 3000))
    process.exitCode = 1
  })
