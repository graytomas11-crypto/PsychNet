import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { XMLValidator } from 'fast-xml-parser'
import { z } from 'zod'
import { govInfoPart, govInfoUrl } from './govinfo'
import type { Snapshot } from '../../lib/updates'

export type Federal = Snapshot['federal']
export type Read = (url: string) => Promise<string>
export const versioner = 'https://www.ecfr.gov/api/versioner/v1/'
const run = promisify(execFile)

// Reserve time for a second publisher, a full-title request and the DEA check
// inside the workflow's five-minute limit. No credentials or user input.
export async function federalText(url: string) {
  if (url !== govInfoUrl && !url.startsWith(versioner)) throw Error('Unexpected CFR host')
  const bulk = url === govInfoUrl || url.endsWith('/title-21.xml')
  const maxBuffer = bulk ? 42_000_000 : 6_000_000
  const seconds = bulk ? 39 : 16
  const { stdout } = await run(
    'curl',
    [
      '-q',
      '-fsSL',
      '--compressed',
      '--proto',
      '=https',
      '--proto-redir',
      '=https',
      '--max-redirs',
      '4',
      '--connect-timeout',
      '8',
      '--max-time',
      String(seconds),
      '--max-filesize',
      String(maxBuffer),
      '-A',
      'PsychNet/2.0 (+https://github.com/graytomas11-crypto/PsychNet)',
      url,
    ],
    { maxBuffer, timeout: (seconds + 3) * 1000 },
  )
  if (stdout.includes('\uFFFD')) throw Error('Invalid CFR encoding')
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
const schedules = ['I', 'II', 'III', 'IV', 'V'] as const
export function entries(xml: string) {
  const sections = Array.from(xml.matchAll(/<DIV8\s+N="1308\.(1[1-5])"[^>]*>([\s\S]*?)<\/DIV8>/g))
  if (sections.length !== 5 || new Set(sections.map((s) => s[1])).size !== 5)
    throw Error('Incomplete federal schedules')
  const data: Federal['compounds'] = {}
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

function current(date: string, floor?: string) {
  z.iso.date().parse(date)
  const age = Date.now() - Date.parse(date)
  if (age < 0 || age >= 14 * 86400000 || (floor && date < floor))
    throw Error('Older or invalid CFR date')
  return date
}

// The unfiltered eCFR title and the GPO bulk release have different XML formats.
function titlePart(title: string) {
  if (
    !/<DIV1 N="21" TYPE="TITLE">/.test(title) ||
    !title.trimEnd().endsWith('</ECFR>') ||
    XMLValidator.validate(title) !== true
  )
    throw Error('Incomplete eCFR title')
  const chapters = Array.from(title.matchAll(/<DIV3 N="II" TYPE="CHAPTER"[^>]*>([\s\S]*?)<\/DIV3>/g))
  if (chapters.length !== 1 || !/DRUG ENFORCEMENT ADMINISTRATION/i.test(chapters[0][1]))
    throw Error('Missing DEA chapter')
  const parts = Array.from(chapters[0][1].matchAll(/<DIV5 N="1308" TYPE="PART"[^>]*>[\s\S]*?<\/DIV5>/g))
  if (parts.length !== 1) throw Error('Expected one Part 1308')
  return parts[0][0]
}

class Conflict extends Error {}
function extract(xml: string, asOf: string, previous?: Federal) {
  if (
    !/<DIV5 N="1308"[^>]*TYPE="PART"/.test(xml) ||
    !/SCHEDULES OF CONTROLLED SUBSTANCES/i.test(xml) ||
    !xml.trimEnd().endsWith('</DIV5>') ||
    XMLValidator.validate(xml) !== true
  )
    throw Error('Invalid Part 1308')
  const compounds = entries(xml)
  for (const [i, roman] of schedules.entries()) {
    const section = '1308.' + (11 + i)
    const head = xml.split('<DIV8 N="' + section + '"')[1]?.split('</HEAD>')[0]
    if (!head?.match(new RegExp('Schedule\\s+' + roman + '\\s*\\.', 'i')))
      throw Error('Unexpected schedule heading')
  }
  if (Object.keys(compounds).length !== Object.keys(identities).length)
    throw Error('Incomplete schedule records')
  if (previous?.asOf === asOf) {
    for (const [slug, row] of Object.entries(compounds)) {
      const old = previous.compounds[slug]
      if (old && (old.schedule !== row.schedule || old.code !== row.code))
        throw new Conflict('Conflicting records dated ' + asOf)
    }
  }
  return compounds
}

export async function readSchedule(read: Read = federalText, previous?: Federal) {
  const floor = previous?.asOf
  let date: string | undefined
  let amended: string | undefined
  try {
    const metadata = JSON.parse(await read(versioner + 'titles.json')).titles
    const titles = metadata.filter((t: { number: number }) => t.number === 21)
    if (titles.length !== 1 || titles[0].reserved) throw Error('Ambiguous title')
    const title = titles[0]
    const through = current(title.up_to_date_as_of, floor)
    if (title.latest_amended_on) {
      amended = z.iso.date().parse(title.latest_amended_on)
      if (amended > through) throw Error('Inconsistent CFR metadata')
    }
    date = through
    const url = versioner + 'full/' + date + '/title-21.xml?part=1308&chapter=II'
    const xml = await read(url)
    return { source: 'ecfr' as const, asOf: date, url, xml, compounds: extract(xml, date, previous) }
  } catch (error) {
    if (error instanceof Conflict) throw error
    console.warn('Primary CFR request failed verification. Checking GovInfo.')
  }
  try {
    const gpo = govInfoPart(await read(govInfoUrl))
    // AMDDATE is an amendment date, never a file modification or fetch date.
    // A bulk edition may lag the agency API. Do not silently accept a rollback.
    const asOf = current(gpo.titleAmended, floor)
    if ((amended && asOf < amended) || (date && asOf < date))
      throw Error('GovInfo predates known eCFR edition')
    return {
      source: 'govinfo' as const,
      asOf,
      url: govInfoUrl,
      xml: gpo.xml,
      volumeAmended: gpo.amended,
      compounds: extract(gpo.xml, asOf, previous),
    }
  } catch (error) {
    if (error instanceof Conflict || !date) throw error
    console.warn('GovInfo unavailable or behind. Checking the full dated eCFR title.')
  }
  const url = versioner + 'full/' + date + '/title-21.xml'
  const xml = titlePart(await read(url))
  return { source: 'ecfr-title' as const, asOf: date, url, xml, compounds: extract(xml, date, previous) }
}
