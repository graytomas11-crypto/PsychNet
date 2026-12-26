// Direct CDER table export. This is a second publication of Drugs@FDA,
// not independent evidence of a particular product's legal status.
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'

const run = promisify(execFile)
const reportUrl = 'https://www.fda.gov/drugs/drug-approvals-and-databases/drugsfda-data-files'
const download = 'https://www.fda.gov/media/89850/download?attachment'
const products =
  'ApplNo\tProductNo\tForm\tStrength\tReferenceDrug\tDrugName\tActiveIngredient\tReferenceStandard'
const submissions =
  'ApplNo\tSubmissionClassCodeID\tSubmissionType\tSubmissionNo\tSubmissionStatus\tSubmissionStatusDate\tSubmissionsPublicNotes\tReviewPriority'

function table(text: string, header: string, minimum: number, visit: (fields: string[]) => void) {
  const lines = text.split(/\r?\n/)
  if (lines[0] !== header || lines.length < minimum + 2 || lines.at(-1) !== '')
    throw Error('Incomplete FDA database table')
  for (let i = 1; i < lines.length - 1; i++) {
    const row = lines[i].split('\t')
    if (row.length !== 8 || !/^\d{6}$/.test(row[0])) throw Error('Invalid FDA database row')
    visit(row)
  }
}

export function screenDatabase(
  productText: string,
  submissionText: string,
  read: (name: string) => void,
  now = Date.now(),
) {
  const names = new Set<string>()
  const productKeys = new Set<string>()
  const actions = new Set<string>()
  const dates = new Set<string>()
  let controlProduct = false,
    controlApproval = false,
    latestReport = ''
  table(productText, products, 51000, ([id, number, , , , brand, ingredient]) => {
    const key = id + number
    if (
      !/^\d{3}$/.test(number) ||
      productKeys.has(key) ||
      !brand.trim() ||
      (!ingredient.trim() && !(key === '221337001' && brand === 'MEDICAL AIR, USP'))
    )
      throw Error('Invalid FDA database product')
    productKeys.add(key)
    names.add(brand)
    if (ingredient) names.add(ingredient)
    if (key === '211243001' && brand === 'SPRAVATO' && ingredient === 'ESKETAMINE HYDROCHLORIDE')
      controlProduct = true
  })
  // Screen every product, even those without a corresponding approval row.
  // AP dates below describe the newest observed action only.
  table(submissionText, submissions, 190000, ([id, , type, number, status, stamp]) => {
    const key = id + type + number
    if (!/^(ORIG|SUPPL)$/.test(type) || !/^\d+$/.test(number) || actions.has(key))
      throw Error('Invalid FDA database action')
    actions.add(key)
    if (status !== 'AP' || !stamp) return
    if (!dates.has(stamp)) {
      if (!/^\d{4}-\d\d-\d\d 00:00:00$/.test(stamp)) throw Error('Invalid FDA action date')
      const date = z.iso.date().parse(stamp.slice(0, 10))
      dates.add(stamp)
      if (date > latestReport) latestReport = date
    }
    if (id === '211243' && type === 'ORIG' && stamp.startsWith('2019-03-05 '))
      controlApproval = true
  })
  if (
    !controlApproval ||
    !controlProduct ||
    !latestReport ||
    Date.parse(latestReport) > now ||
    now - Date.parse(latestReport) > 28 * 86400000
  )
    throw Error('Missing control or stale FDA database')
  names.forEach((name) => read(name))
  return { latestReport, reportUrl }
}

export async function fdaDatabase(
  read: (name: string) => void,
): Promise<{ latestReport: string; reportUrl: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'psychnet-cder-'))
  const file = join(dir, 'drugs.zip')
  try {
    await run(
      'curl',
      [
        '-q',
        '-fsS',
        '--proto',
        '=https',
        '--max-filesize',
        '15000000',
        '--max-time',
        '35',
        '--connect-timeout',
        '12',
        '-A',
        'PsychNet/2.0 (+https://github.com/graytomas11-crypto/PsychNet)',
        '-o',
        file,
        download,
      ],
      { timeout: 40000 },
    )
    // Only read the two named members. Never extract archive paths on disk.
    const extract = async (name: string) => {
      const { stdout } = await run('unzip', ['-p', file, name], {
        maxBuffer: 20000000,
        timeout: 15000,
        encoding: 'buffer',
      })
      return new TextDecoder('windows-1252').decode(stdout)
    }
    return screenDatabase(await extract('Products.txt'), await extract('Submissions.txt'), read)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
