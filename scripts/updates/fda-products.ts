// Product-name screening for Georgia HB 382. Neither a positive match nor
// an absent name establishes approval, the formulation or federal scheduling.
import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import { fdaDatabase } from './fda-secondary'

const run = promisify(execFile)
const day = 86400000
const root = 'https://download.open.fda.gov/drug/drugsfda/'
const catalog = z.object({
  export_date: z.iso.date(),
  total_records: z.number().int().min(29000),
  partitions: z
    .array(z.object({ file: z.string(), records: z.number().int().positive() }))
    .min(1)
    .max(4),
})
const application = z.object({
  application_number: z.string().regex(/^(?:NDA|ANDA|BLA)\d{5,6}$/),
  submissions: z
    .array(
      z.object({
        submission_status_date: z
          .string()
          .regex(/^\d{8}$/)
          .optional(),
      }),
    )
    .optional(),
  openfda: z.object({ unii: z.array(z.string()).optional() }).optional(),
  products: z
    .array(
      z.object({
        product_number: z.string().regex(/^\d{3}$/),
        brand_name: z.string().trim().min(1),
        active_ingredients: z
          .array(z.object({ name: z.string().trim().min(1) }))
          .nonempty()
          .optional(),
      }),
    )
    .nonempty()
    .optional(),
})

// FDA substance registry identifiers 7WNP51KA7M and 2RV7212BP0 and aliases.
// Broad parent names also warrant review. No automatic product qualification.
function signals() {
  const flags = { lsd: false, psilocybin: false }
  function read(text: string) {
    const name = text.replace(/[‐‑‒–—−]/g, '-')
    if (
      /\b(?:lysergide|lysergic[ -]+acid[ -]+diethylamide|LSD(?:-?25)?|(?:DT|MM)[ -]?120|7WNP51KA7M)\b/i.test(
        name,
      )
    )
      flags.lsd = true
    if (/\b(?:psilocybine?|COMP[ -]?360|CY[ -]?39|indocybin|2RV7212BP0)\b/i.test(name))
      flags.psilocybin = true
  }
  return { flags, read }
}

function clean(text: string) {
  return text
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// The monthly CDER report can list decisions newer than the bulk export.
// Tentative approvals are included as review signals only.
function monthly(html: string, month: string, read: (name: string) => void) {
  const label = new Date(month + '-01').toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  const table = /<table\b[^>]*summary="FDA Approved Drug Products"[^>]*>([\s\S]*?)<\/table>/i.exec(
    html,
  )?.[1]
  const rows = table?.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)
  if (
    !table ||
    !rows ||
    !clean(html).includes('All Approvals and Tentative Approvals ' + label) ||
    !clean(rows[0]).startsWith('Approval Date Drug Name Submission Active Ingredients ') ||
    rows.length !== table.match(/<tr\b/gi)?.length ||
    !/<\/thead>/i.test(table) ||
    (rows.length > 1 && !/<\/tbody>/i.test(table))
  )
    throw Error('Missing FDA monthly approvals report')
  let newest = ''
  for (const row of rows.slice(1)) {
    const fields = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => clean(m[1]))
    const date = z.iso.date().parse(fields[0]?.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, '$3-$1-$2'))
    if (
      fields.length !== 7 ||
      !date.startsWith(month) ||
      !fields[1] ||
      !fields[3] ||
      !/^(Tentative )?Approval$/.test(fields[6])
    )
      throw Error('Invalid FDA approval row')
    read(fields[1])
    read(fields[3])
    if (date > newest) newest = date
  }
  return newest
}

export async function screenProducts(
  metadata: unknown,
  load: (url: string) => Promise<unknown>,
  report: (url: string) => Promise<string>,
  now = Date.now(),
  fallback?: typeof fdaDatabase,
) {
  const { export_date: asOf, total_records, partitions } = catalog.parse(metadata)
  const today = new Date(now).toISOString().slice(0, 10)
  if (
    asOf > today ||
    now - Date.parse(asOf) > 14 * day ||
    partitions.reduce((sum, p) => sum + p.records, 0) !== total_records
  )
    throw Error('Stale or incomplete FDA export')
  const { flags, read } = signals()
  const applications = new Set<string>()
  let products = 0,
    missing = 0,
    control = false,
    latest = ''
  for (const [index, part] of partitions.entries()) {
    // Only request the FDA's registered partition sequence, never arbitrary
    // hosts, paths or filenames supplied by upstream data.
    const sequence = (n: number) => String(n).padStart(4, '0')
    const url =
      root + 'drug-drugsfda-' + sequence(index + 1) + '-of-' + sequence(partitions.length) + '.json.zip'
    if (part.file !== url) throw Error('Unexpected FDA partition')
    const file = z
      .object({
        meta: z.object({
          last_updated: z.literal(asOf),
          results: z.object({ total: z.number().int() }),
        }),
        results: z.array(z.unknown()),
      })
      .parse(await load(url))
    if (file.results.length !== part.records || file.meta.results.total !== part.records)
      throw Error('Incomplete FDA partition')
    for (const row of file.results) {
      const item = application.parse(row)
      const id = item.application_number
      if (applications.has(id)) throw Error('Repeated FDA application')
      applications.add(id)
      for (const s of item.submissions ?? []) {
        if (s.submission_status_date && s.submission_status_date > latest)
          latest = s.submission_status_date
      }
      item.openfda?.unii?.forEach(read)
      // Some applications have no product details in the FDA export. Report
      // that count explicitly instead of treating each as a screened product.
      if (!item.products) missing++
      const seen = new Set<string>()
      for (const p of item.products ?? []) {
        if (seen.has(p.product_number)) throw Error('Repeated FDA product')
        seen.add(p.product_number)
        products++
        read(p.brand_name)
        // The current export has one medical gas with no ingredient field.
        if (!p.active_ingredients && !(id === 'NDA221337' && p.brand_name === 'MEDICAL AIR, USP'))
          throw Error('Missing FDA active ingredient')
        for (const ingredient of p.active_ingredients ?? []) {
          read(ingredient.name)
          if (
            id === 'NDA211243' &&
            p.brand_name === 'SPRAVATO' &&
            ingredient.name === 'ESKETAMINE HYDROCHLORIDE'
          )
            control = true
        }
      }
    }
  }
  const latestSubmission = z.iso.date().parse(latest.replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3'))
  if (
    !control ||
    applications.size !== total_records ||
    products < 51000 ||
    missing > total_records * 0.02 ||
    latestSubmission > asOf ||
    now - Date.parse(latestSubmission) > 28 * day
  )
    throw Error('Incomplete or stale FDA product records')

  let latestReport = '',
    reportUrl = ''
  let directDatabase = false
  try {
    const month = new Date(latestSubmission.slice(0, 7) + '-01')
    while (month.getTime() <= now) {
      reportUrl =
        'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=reportsSearch.process&rptName=0&reportSelectMonth=' +
        (month.getUTCMonth() + 1) +
        '&reportSelectYear=' +
        month.getUTCFullYear()
      const recent = monthly(await report(reportUrl), month.toISOString().slice(0, 7), read)
      // Before its first decision the new month has a complete report header
      // but no tbody. An empty historical month is not adequate coverage.
      if (
        !recent &&
        (month.toISOString().slice(0, 7) !== today.slice(0, 7) || Number(today.slice(-2)) > 7)
      )
        throw Error('Empty FDA approval report')
      if (recent > latestReport) latestReport = recent
      month.setUTCMonth(month.getUTCMonth() + 1)
    }
    if (latestReport < latestSubmission || latestReport > today)
      throw Error('FDA monthly reports incomplete')
  } catch (error) {
    // Some networks can read the complete FDA exports but receive an HTML
    // error from the CDER viewer. Validate the direct product and action
    // tables instead. Never treat an error page as an empty drug list.
    if (!fallback) throw error
    const alternative = await fallback(read)
    if (alternative.latestReport < latestSubmission || alternative.latestReport > today)
      throw Error('Outdated supplemental FDA actions')
    directDatabase = true
    latestReport = alternative.latestReport
    reportUrl = alternative.reportUrl
  }
  return {
    asOf,
    latestSubmission,
    latestReport,
    directDatabase,
    reportUrl,
    applications: applications.size,
    products,
    missing,
    url: 'https://open.fda.gov/apis/drug/drugsfda/download/',
    ...flags,
  }
}

async function get(url: string, limit: number) {
  const { stdout } = await run(
    'curl',
    [
      '-q',
      '-fsS',
      '--proto',
      '=https',
      '--compressed',
      '--max-filesize',
      String(limit),
      '--max-time',
      '35',
      '--connect-timeout',
      '12',
      '-A',
      'PsychNet/2.0 (+https://github.com/graytomas11-crypto/PsychNet)',
      url,
    ],
    { encoding: 'buffer', maxBuffer: limit, timeout: 40000 },
  )
  return stdout
}

export async function fdaProducts() {
  const manifest = JSON.parse(
    (await get('https://api.fda.gov/download.json', 2_000_000)).toString('utf8'),
  )
  const dir = await mkdtemp(join(tmpdir(), 'psychnet-fda-'))
  try {
    return await screenProducts(
      manifest?.results?.drug?.drugsfda,
      async (url) => {
        const archive = join(dir, 'export.zip')
        await writeFile(archive, await get(url, 20_000_000))
        // Read one expected member only, without extracting paths from the ZIP.
        const name = url.slice(root.length, -4)
        const { stdout } = await run('unzip', ['-p', archive, name], {
          maxBuffer: 180_000_000,
          timeout: 30000,
          encoding: 'buffer',
        })
        return JSON.parse(stdout.toString('utf8'))
      },
      async (url) => (await get(url, 3_000_000)).toString('utf8'),
      Date.now(),
      fdaDatabase,
    )
  } finally {
    await rm(dir, { force: true, recursive: true })
  }
}
