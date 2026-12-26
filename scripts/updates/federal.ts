import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkDea } from './dea-list'
import { readSchedule, type Federal, type Read } from './schedule'
export { entries } from './schedule'

const file = 'public/updates/federal.json'
export function retainFederal(previous: Federal) {
  return { ...previous, status: 'stale' as const }
}

export async function refreshFederal(
  previous?: Federal,
  read?: Read,
  corroborate = checkDea,
): Promise<Federal> {
  try {
    const result = await readSchedule(read, previous)
    const { source, asOf, compounds, volumeAmended } = result
    let deaCompared: string | undefined
    if (source !== 'ecfr') {
      const list = await corroborate(compounds).catch(() => undefined)
      if (list && !list.agrees) throw Error('Backup and DEA schedules disagree')
      if (!list) console.warn('Supplementary DEA list unavailable. Using the full regulation only.')
      deaCompared = list?.date
    }
    const checkedAt = new Date().toISOString()
    if (previous?.checkedAt && previous.checkedAt >= checkedAt) throw Error('Invalid check time')
    console.log(
      'Federal schedules:',
      source,
      asOf,
      Object.keys(compounds).length,
      'records.',
      deaCompared ? 'DEA comparison ' + deaCompared : '',
    )
    return { checkedAt, asOf, source, volumeAmended, deaCompared, status: 'ok', compounds }
  } catch (error) {
    if (!previous) throw error
    console.warn('Federal sources failed verification. Preserving the last check and edition.')
    return retainFederal(previous)
  }
}

export async function readFederal(): Promise<Federal> {
  return JSON.parse(await readFile(file, 'utf8'))
}
export async function saveFederal(record: Federal) {
  await writeFile(file, JSON.stringify(record, null, 2) + '\n')
}

async function main() {
  const previous = await readFederal().catch((err: NodeJS.ErrnoException) => {
    if (err.code !== 'ENOENT') throw err
    return undefined
  })
  if (process.argv[2] === 'interrupted') {
    if (!previous) throw Error('Missing federal snapshot')
    return saveFederal(retainFederal(previous))
  }
  await saveFederal(await refreshFederal(previous))
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
