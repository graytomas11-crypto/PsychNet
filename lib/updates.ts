import { z } from 'zod'
import compounds from '@/data/compounds.json'
import states from '@/data/states.json'

export const dailyURL =
  'https://raw.githubusercontent.com/graytomas11-crypto/PsychNet/data-live/current.json'
export const feeds = ['laws', 'bills', 'research', 'federal'] as const
export type Feed = (typeof feeds)[number]
export const allStates = states.map((x) => x.code).filter((x) => x !== 'DC')
export const slugs = compounds.map((x) => x.slug)
const slug = z.string().refine((x) => slugs.includes(x))
const url = z
  .string()
  .max(2200)
  .refine((s) => {
    try {
      const u = new URL(s)
      return /^https?:$/.test(u.protocol) && !u.username && !u.password && !!u.hostname
    } catch {
      return false
    }
  })
const time = z.iso.datetime({ offset: true })
const check = {
  checkedAt: time.nullable(),
  status: z.enum(['ok', 'unavailable', 'stale', 'partial']),
  note: z.string().max(900).optional(),
}
const scheduleSource = z.enum(['ecfr', 'ecfr-title', 'govinfo'])
const federal = z.object({
  source: scheduleSource.optional(),
  volumeAmended: z.iso.date().optional(),
  deaCompared: z.iso.date().optional(),
  ...check,
  asOf: z.iso.date(),
  compounds: z.record(
    slug,
    z.object({
      code: z.string(),
      term: z.string(),
      relation: z.string().optional(),
      schedule: z.enum(['I', 'II', 'III', 'IV', 'V']),
      url,
    }),
  ),
})
const notice = z.object({ id: z.string(), url, type: z.string().max(100) })
const research = z.object({
  checkedAt: time,
  audit: z.object({ ...check, checked: z.number(), total: z.number(), notices: z.array(notice) }),
  compounds: z.record(
    slug,
    z.object({
      ...check,
      url,
      items: z
        .array(
          z.object({
            id: z.string(),
            title: z.string().min(1).max(1800),
            url,
            date: z.string(),
            journal: z.string(),
            kind: z.string(),
            doi: z.string().optional(),
          }),
        )
        .max(100),
    }),
  ),
})
const verification = z.object({
  official: url,
  copy: url,
  asOf: z.iso.date().optional(),
  result: z.enum(['match', 'different', 'official-only', 'copy-only']),
})
export type Verification = z.infer<typeof verification>
// These are review signals. The monitor never infers an effective date.
const signals = z.object({ fda: z.boolean(), dea: z.boolean(), schedule: z.boolean() })
const georgiaEvidence = z.object({
  lsd: signals,
  psilocybin: signals,
  fdaExport: z.iso.date(),
  latestSubmission: z.iso.date(),
  reportDate: z.iso.date(),
  directDatabase: z.boolean().optional(),
  lastMonthly: z.iso.date().optional(),
  products: z.number().int().positive(),
  applications: z.number().int().positive(),
  withoutProducts: z.number().int().nonnegative(),
  deaRules: z.number().int().positive(),
  deaThrough: z.iso.date(),
  ecfr: z.iso.date(),
  scheduleSource: scheduleSource.optional(),
  usc: z.iso.date(),
  exception: z.string().max(120).optional(),
})
export type GeorgiaEvidence = z.infer<typeof georgiaEvidence>
const laws = z.object({
  checkedAt: time,
  states: z.record(
    z.string().regex(/^[A-Z]{2}$/),
    z.object({
      ...check,
      sources: z
        .array(
          z.object({
            ...check,
            title: z.string().min(1),
            url,
            changedAt: time.nullish(),
            verification: verification.optional(),
            guide: z
              .object({
                ...check,
                title: z.string().min(1).max(200),
                url,
                changedAt: time.nullish(),
                matches: z.array(slug),
                digest: z.string().optional(),
                terms: z.record(slug, z.string()).optional(),
              })
              .optional(),
            retryable: z.boolean().optional(),
            citations: z
              .array(z.object({ title: z.string().min(1).max(220), url }))
              .min(1)
              .max(16)
              .optional(),
            conditions: georgiaEvidence.optional(),
            resolver: z
              .string()
              .regex(/^[A-Z0-9]{2,12}$/)
              .optional(),
            edition: z.string().max(20).optional(),
            related: z.object({ title: z.string().min(1).max(200), url }).optional(),
            matches: z.array(slug),
            terms: z.record(slug, z.string()).optional(),
            digest: z.string().optional(),
          }),
        )
        .min(1)
        .max(50),
    }),
  ),
})
const bill = z.object({
  key: z.string().optional(),
  textOnly: z.array(slug).optional(),
  id: z.string().min(1),
  title: z.string().min(1).max(2500),
  url,
  date: z.string(),
  action: z.string(),
  session: z.string().optional(),
  textUrl: url.optional(),
  compounds: z.array(slug),
  status: z.enum(['active', 'enacted', 'closed', 'unknown']),
})
const bills = z.object({
  retryAfter: time.optional(),
  checkedAt: time,
  states: z.record(
    z.string().regex(/^[A-Z]{2}$/),
    z.object({
      ...check,
      url,
      session: z.string().optional(),
      sourceAt: time.nullish(),
      latestAction: z.string().nullish(),
      scanned: z.number().int().nonnegative().optional(),
      candidates: z.number().int().nonnegative().max(3000).optional(),
      pending: z.array(z.string().min(1).max(350)).min(1).max(3000).optional(),
      items: z.array(bill).max(5000),
    }),
  ),
})
export const shape = z.object({ research, bills, laws, federal })
export type Snapshot = z.infer<typeof shape>
export type Check = Pick<Snapshot['federal'], 'status' | 'checkedAt'>
export type BillItem = z.infer<typeof bill>
export function parseUpdates(raw: unknown) {
  const item = shape.parse(raw)
  const f = item.federal
  if (
    f.asOf > new Date().toISOString().slice(0, 10) ||
    (f.source === 'govinfo' ? !f.volumeAmended || f.volumeAmended > f.asOf : !!f.volumeAmended) ||
    (f.deaCompared &&
      (!f.source || f.source === 'ecfr' || !f.checkedAt || f.deaCompared > f.checkedAt.slice(0, 10))) ||
    (f.status === 'ok' && slugs.some((s) => !f.compounds[s]))
  )
    throw Error('Invalid federal schedule evidence')
  for (const code of allStates) {
    if (!item.laws.states[code]?.sources.length || !item.bills.states[code])
      throw Error('Missing state ' + code)
  }
  for (const code of ['DC', 'US'])
    if (!item.bills.states[code]) throw Error('Missing legislature ' + code)
  for (const [code, region] of Object.entries(item.bills.states)) {
    if (
      region.pending &&
      (region.status === 'ok' ||
        !region.candidates ||
        region.pending.length > region.candidates ||
        region.pending.some((key) => !key.startsWith(code + ':')) ||
        new Set(region.pending).size !== region.pending.length)
    )
      throw Error('Inconsistent pending bills for ' + code)
  }
  for (const source of item.laws.states.GA.sources) {
    if (source.resolver !== 'GA382' || source.status !== 'ok') continue
    const evidence = source.conditions
    if (
      !evidence ||
      !source.citations?.length ||
      [evidence.lsd, evidence.psilocybin].some((s) => s.fda || s.dea || s.schedule)
    )
      throw Error('Inconsistent Georgia review status')
  }
  for (const name of slugs) if (!item.research.compounds[name]) throw Error('Missing compound ' + name)
  for (const feed of feeds) {
    const checked = item[feed].checkedAt
    if (!checked || Date.parse(checked) > Date.now() + 86400000)
      throw Error('Invalid check date for ' + feed)
  }
  return item
}
export const outdated = (at: string | null | undefined, now = Date.now()) =>
  !at || !Number.isFinite(Date.parse(at)) || now - Date.parse(at) > 48 * 3600 * 1000
export function statusText(source: Check, now = Date.now()) {
  if (source.status === 'unavailable' || !source.checkedAt) return 'Unavailable'
  if (source.status === 'stale' || outdated(source.checkedAt, now)) return 'Last known data'
  return source.status === 'partial' ? 'Partial check' : 'Checked'
}
export const newest = (data: Snapshot) =>
  feeds
    .map((key) => data[key].checkedAt || '')
    .sort()
    .at(-1)!
export const isWithdrawn = (type: string) => /retract|withdraw|expression of concern/i.test(type)
