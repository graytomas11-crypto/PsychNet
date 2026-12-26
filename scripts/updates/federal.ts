import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const file = 'public/updates/federal.json'
const endpoint = 'https://www.ecfr.gov/api/versioner/v1/'
const run = promisify(execFile)
async function load(path: string) {
  const { stdout } = await run(
    'curl',
    ['-fsSL', '--compressed', '--retry', '2', '--proto', '=https', '--max-time', '40', endpoint + path],
    { maxBuffer: 6_000_000, timeout: 125000 },
  )
  return stdout
}

// Verify both the official DEA drug code and a primary term rather than
// matching substrings in a different substance (e.g. deschloroketamine).
const identities: Record<string, [string, string, string?]> = {
  psilocybin: ['7437', 'Psilocybin'],
  mdma: ['7405', '3,4-methylenedioxymethamphetamine'],
  lsd: ['7315', 'Lysergic acid diethylamide'],
  ketamine: ['7285', 'Ketamine'],
  ibogaine: ['7260', 'Ibogaine'],
  dmt: ['7435', 'Dimethyltryptamine'],
  mescaline: ['7381', 'Mescaline'],
  ayahuasca: [
    '7435',
    'Dimethyltryptamine',
    'DMT is a possible constituent. This listing alone does not establish the status of a particular preparation.',
  ],
  '5-meo-dmt': ['7431', '5-methoxy-N,N-dimethyltryptamine'],
  esketamine: [
    '7285',
    'Ketamine',
    'The ketamine entry covers isomers. Check the exact product and applicable medical rules.',
  ],
}
const schedules = ['I', 'II', 'III', 'IV', 'V']
export function entries(xml: string) {
  const sections = Array.from(xml.matchAll(/<DIV8\s+N="1308\.(1[1-5])"[^>]*>([\s\S]*?)<\/DIV8>/g))
  if (sections.length !== 5) throw Error('Incomplete federal schedules')
  const data: Record<
    string,
    { schedule: string; code: string; term: string; url: string; relation?: string }
  > = {}
  for (const [slug, [code, term, relation]] of Object.entries(identities)) {
    for (const [, part, content] of sections) {
      for (const row of content.matchAll(/<TR>([\s\S]*?)<\/TR>/g)) {
        const cols = Array.from(row[1].matchAll(/<TD\b[^>]*>([^<]+)<\/TD>/g), (m) => m[1].trim())
        const name = cols[0]?.replace(/^\(\d+\)\s*/, '') || ''
        if (
          cols[1] !== code ||
          !name.toLowerCase().startsWith(term.toLowerCase()) ||
          /^[a-z]/i.test(name.slice(term.length))
        )
          continue
        if (slug === 'esketamine' && !/\bisomers\b/i.test(name)) continue
        if (data[slug]) throw Error('Ambiguous federal schedule ' + code)
        data[slug] = {
          term,
          code,
          schedule: schedules[Number(part) - 11],
          url: 'https://www.ecfr.gov/current/title-21/chapter-II/part-1308/section-1308.' + part,
          relation,
        }
      }
    }
  }
  // A disappeared code is never proof of descheduling.
  if (Object.keys(data).length < 6) throw Error('Unexpected eCFR layout')
  return data
}
async function main() {
  let previous
  try {
    previous = JSON.parse(await readFile(file, 'utf8'))
  } catch {}
  const checkedAt = new Date().toISOString()
  try {
    const title = JSON.parse(await load('titles.json')).titles.find(
      (t: { number: number }) => t.number === 21,
    )
    const asOf = title.up_to_date_as_of
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || previous?.asOf > asOf) throw Error('Invalid eCFR edition')
    const compounds = entries(await load('full/' + asOf + '/title-21.xml?part=1308&chapter=II'))
    const status = Object.keys(compounds).length === 10 ? 'ok' : 'partial'
    await writeFile(file, JSON.stringify({ checkedAt, asOf, status, compounds }, null, 2) + '\n')
    console.log('Federal schedules checked through', asOf, Object.keys(compounds).length, 'records')
  } catch (e) {
    if (!previous?.asOf) throw e
    console.warn('Federal source unavailable. Preserving dated data.')
    await writeFile(file, JSON.stringify({ ...previous, status: 'stale' }, null, 2) + '\n')
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
