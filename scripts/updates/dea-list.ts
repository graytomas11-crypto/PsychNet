// DEA lists parent substances. A match corroborates eight parent codes only.
// Keep the legal edition date and any isomer/constituent notes from the CFR.
import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'

export const deaListUrl = 'https://www.deadiversion.usdoj.gov/schedules/orangebook/d_cs_drugcode.pdf'
export type DeaRow = { term: string; code: string; schedule: string }
const run = promisify(execFile)
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const codes = ['7260', '7285', '7315', '7381', '7405', '7431', '7435', '7437']
const schedule = /^(I|II|III|IV|V)$/

export function compareDea(text: string, compounds: Record<string, DeaRow>, now = Date.now()) {
  const expected = new Map<string, DeaRow>()
  for (const { term, code, schedule: value } of Object.values(compounds)) {
    const prior = expected.get(code)
    const name = term.toLowerCase()
    if (
      !codes.includes(code) ||
      !name ||
      !schedule.test(value) ||
      (prior && (prior.term !== name || prior.schedule !== value))
    )
      throw Error('Invalid or conflicting parent codes')
    expected.set(code, { term: name, code, schedule: value })
  }
  const names = new Set([...expected.values()].map((r) => r.term))
  if (names.size !== codes.length) throw Error('Incomplete parent codes')

  const pages = text.trim().split('\f')
  if (pages.length < 20 || pages.length > 60) throw Error('Incomplete DEA list')
  let date = '',
    agrees = true,
    rows = 0
  const seen = new Set<string>()
  for (const [index, page] of pages.entries()) {
    const lines = page
      .trim()
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/\s+/g, ' '))
    const footer = /^(\d{1,2})-([A-Z][a-z]{2})-(\d{2}) Page (\d+) of (\d+)$/.exec(lines.at(-1) ?? '')
    if (
      !footer ||
      Number(footer[4]) !== index + 1 ||
      Number(footer[5]) !== pages.length ||
      lines.at(-2) !== 'Controlled Substances - by Controlled Substance Code Number' ||
      !lines.includes('SUBSTANCE CSCN SCH NARC OTHER NAMES')
    )
      throw Error('Incomplete DEA page')
    // Use the printed date, not the web server's later upload time.
    const month = String(months.indexOf(footer[2]) + 1).padStart(2, '0')
    const printed = z.iso.date().parse(['20' + footer[3], month, footer[1].padStart(2, '0')].join('-'))
    const age = now - Date.parse(printed)
    if ((date && printed !== date) || age < 0 || age > 90 * 86400000)
      throw Error('Inconsistent or stale DEA dates')
    date = printed
    const start = rows
    for (const line of lines) {
      const row = /^(.+?) (\d{4}) (\S+) [YN](?: |$)/.exec(line)
      if (!row) continue
      const [, term, code, value] = row
      if (schedule.test(value)) rows++
      const parent = expected.get(code)
      if (!parent && !names.has(term.toLowerCase())) continue
      if (!parent || term.toLowerCase() !== parent.term || !schedule.test(value) || seen.has(code))
        throw Error('Ambiguous DEA parent entry')
      seen.add(code)
      if (parent.schedule !== value) agrees = false
    }
    if (rows === start) throw Error('Empty DEA page')
  }
  if (rows < 500 || seen.size !== codes.length) throw Error('Missing DEA entries')
  return { date, agrees }
}

export async function checkDea(compounds: Record<string, DeaRow>) {
  const { stdout: pdf } = await run(
    'curl',
    [
      '-q',
      '-fsS',
      '--proto',
      '=https',
      '--max-filesize',
      '1200000',
      '--max-time',
      '19',
      '--connect-timeout',
      '7',
      '-A',
      'PsychNet/2.0 (+https://github.com/graytomas11-crypto/PsychNet)',
      deaListUrl,
    ],
    { encoding: 'buffer', maxBuffer: 1200000, timeout: 20000 },
  )
  if (pdf.subarray(0, 5).toString() !== '%PDF-') throw Error('Missing DEA PDF')
  const dir = await mkdtemp(join(tmpdir(), 'psychnet-dea-'))
  try {
    const path = join(dir, 'list.pdf')
    await writeFile(path, pdf)
    const { stdout } = await run('pdftotext', ['-layout', path, '-'], {
      maxBuffer: 400000,
      timeout: 5000,
    })
    return compareDea(stdout, compounds)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
