/** Validate the offline library, or explicitly mirror it to an existing PsychNet schema. */
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import compounds from '../data/compounds.json'
import studies from '../data/studies.json'
import policies from '../data/policies.json'
import bills from '../data/bills.json'

const text = z.string().refine((s) => Boolean(s.trim()) && !s.includes('\0'))
const key = z.string().regex(/^[a-z0-9-]+$/)
const code = z.string().regex(/^[A-Z]{2}$/)
const ids = z
  .array(key)
  .min(1)
  .refine((list) => new Set(list).size === list.length)
const url = z.string().refine((value) => {
  if (!/^https:\/\/[^\s]+$/.test(value) || !URL.canParse(value)) return false
  const parsed = new URL(value)
  return !(parsed.username || parsed.password || value.includes('\\'))
})
const source = z.strictObject({ id: key, title: text, url })
const profile = z.strictObject({
  name: text,
  summary: text,
  summarySources: ids,
  sections: z
    .array(
      z.strictObject({
        title: text,
        claims: z.array(z.strictObject({ text, sources: ids })).min(1),
      }),
    )
    .min(1),
})
const library = z.strictObject({
  compounds: z.array(profile.extend({ slug: key, category: text })).min(1),
  studies: z
    .array(
      source.extend({
        venue: text,
        year: z
          .int()
          .min(1700)
          .max(new Date().getUTCFullYear() + 1),
        kind: z.enum(['study', 'review', 'regulatory']),
        abstract: text,
        compounds: ids,
        chunks: z.array(z.strictObject({ text, tags: z.array(text).min(1) })).min(1),
      }),
    )
    .min(1),
  policies: z
    .array(
      profile.extend({
        code,
        tier: z.enum(['regulated', 'municipal', 'prohibited', 'legislation', 'enacted']),
        reviewed: z.iso.date(),
        sources: z.array(source).min(1),
      }),
    )
    .min(1),
  bills: z
    .array(
      z.strictObject({
        id: key,
        code,
        number: text,
        title: text,
        status: text,
        asOf: z.iso.date(),
        url,
        text,
        summary: z.array(text).length(3),
      }),
    )
    .min(1),
})

class InputError extends Error {}
function unique(label: string, values: string[]) {
  const set = new Set(values)
  if (set.size !== values.length) throw new InputError('Duplicates in ' + label)
  return set
}

function checkClaims(entry: z.infer<typeof profile>, allowed: Set<string>, required: string[]) {
  const sections = unique(
    entry.name + ' headings',
    entry.sections.map((s) => s.title),
  )
  for (const heading of required) {
    if (!sections.has(heading)) throw new InputError(entry.name + ' lacks ' + heading)
  }
  const references = [
    ...entry.summarySources,
    ...entry.sections.flatMap((s) => s.claims.flatMap((c) => c.sources)),
  ]
  for (const id of references) {
    if (!allowed.has(id))
      throw new InputError(entry.name + ' has an unresolved or unrelated citation: ' + id)
  }
}

export function validateSeed(data: unknown = { compounds, studies, policies, bills }) {
  const checked = library.parse(data)
  const slugs = unique(
    'compound slugs',
    checked.compounds.map((c) => c.slug),
  )
  unique(
    'study IDs',
    checked.studies.map((s) => s.id),
  )
  unique(
    'study URLs',
    checked.studies.map((s) => s.url),
  )
  for (const study of checked.studies) {
    if (!study.compounds.every((slug) => slugs.has(slug)))
      throw new InputError('Unknown compound on ' + study.id)
    if (/^\d+$/.test(study.id) && study.url !== 'https://pubmed.ncbi.nlm.nih.gov/' + study.id + '/') {
      throw new InputError('PubMed ID and URL disagree on ' + study.id)
    }
  }
  for (const compound of checked.compounds) {
    const allowed = new Set(
      checked.studies.filter((s) => s.compounds.includes(compound.slug)).map((s) => s.id),
    )
    checkClaims(compound, allowed, [
      'Pharmacology',
      'Clinical evidence',
      'Therapeutic targets',
      'Risks & interactions',
    ])
  }
  const codes = unique(
    'jurisdiction codes',
    checked.policies.map((p) => p.code),
  )
  for (const policy of checked.policies) {
    const allowed = unique(
      policy.code + ' sources',
      policy.sources.map((s) => s.id),
    )
    checkClaims(policy, allowed, ['Possession', 'Therapeutic facilitation', 'Spores & cultivation'])
  }
  unique(
    'bill IDs',
    checked.bills.map((b) => b.id),
  )
  for (const bill of checked.bills) {
    if (!codes.has(bill.code)) throw new InputError('Unknown jurisdiction on ' + bill.id)
  }
  return checked
}

type Query = (sql: string, params?: unknown[]) => Promise<unknown>

// Pass a query method bound to one connection. Statements use JSON parameters for
// bulk insertion. Only child rows of entries in this seed are synchronized.
export async function seedPostgres(query: Query, data: unknown) {
  const { compounds, studies, policies, bills } = validateSeed(data)
  const science = studies.flatMap((s) =>
    s.chunks.map((chunk, i) => ({
      study_id: s.id,
      ordinal: i + 1,
      body: chunk.text,
      tags: chunk.tags,
    })),
  )
  const law = policies.flatMap((p) =>
    [
      { heading: 'Summary', text: p.summary, sources: p.summarySources },
      ...p.sections.flatMap((s) => s.claims.map((c) => ({ heading: s.title, ...c }))),
    ].map((c, ordinal) => ({
      jurisdiction: p.code,
      ordinal,
      heading: c.heading,
      body: c.text,
      sources: c.sources,
    })),
  )
  const bulk = (sql: string, rows: unknown[]) => query(sql, [JSON.stringify(rows)])

  await query('BEGIN')
  try {
    await bulk(
      `insert into psychnet.compounds (slug,name,category,summary,summary_sources,sections)
      select * from jsonb_to_recordset($1) as x(slug text,name text,category text,summary text,"summarySources" text[],sections jsonb)
      on conflict (slug) do update set name=excluded.name, category=excluded.category,
        summary=excluded.summary, summary_sources=excluded.summary_sources, sections=excluded.sections`,
      compounds,
    )
    await bulk(
      `insert into psychnet.studies (id,title,url,venue,year,kind,abstract)
      select * from jsonb_to_recordset($1) as x(id text,title text,url text,venue text,year int,kind text,abstract text)
      on conflict (id) do update set title=excluded.title, url=excluded.url, venue=excluded.venue,
        year=excluded.year, kind=excluded.kind, abstract=excluded.abstract`,
      studies,
    )
    await query('delete from psychnet.study_compounds where study_id = any($1::text[])', [
      studies.map((s) => s.id),
    ])
    await bulk(
      `insert into psychnet.study_compounds (study_id,compound_slug)
      select id,unnest(compounds) from jsonb_to_recordset($1) as x(id text,compounds text[])`,
      studies,
    )
    await bulk(
      `delete from psychnet.study_chunks c using jsonb_to_recordset($1) as x(id text,chunks jsonb)
      where c.study_id=x.id and c.ordinal > jsonb_array_length(x.chunks)`,
      studies,
    )
    await bulk(
      `insert into psychnet.study_chunks as c (study_id,ordinal,body,tags)
      select * from jsonb_to_recordset($1) as x(study_id text,ordinal int,body text,tags text[])
      on conflict (study_id,ordinal) do update set tags=excluded.tags, body=excluded.body,
        embedding=case when c.body=excluded.body then c.embedding end`,
      science,
    )

    await bulk(
      `insert into psychnet.jurisdictions (code,name,tier,reviewed_on)
      select * from jsonb_to_recordset($1) as x(code text,name text,tier text,reviewed date)
      on conflict (code) do update set name=excluded.name, tier=excluded.tier, reviewed_on=excluded.reviewed_on`,
      policies,
    )
    const codes = policies.map((p) => p.code)
    await query('delete from psychnet.statute_citations where jurisdiction = any($1::text[])', [codes])
    await query('delete from psychnet.statutes where jurisdiction = any($1::text[])', [codes])
    await bulk(
      `insert into psychnet.statutes (jurisdiction,id,title,url)
      select * from jsonb_to_recordset($1) as x(jurisdiction text,id text,title text,url text)`,
      policies.flatMap((p) => p.sources.map((s) => ({ jurisdiction: p.code, ...s }))),
    )
    await bulk(
      `delete from psychnet.statute_chunks c using
      (select jurisdiction, max(ordinal) as last from jsonb_to_recordset($1) as x(jurisdiction text,ordinal int)
       group by jurisdiction) as n where c.jurisdiction=n.jurisdiction and c.ordinal>n.last`,
      law,
    )
    await bulk(
      `insert into psychnet.statute_chunks as c (jurisdiction,ordinal,heading,body)
      select * from jsonb_to_recordset($1) as x(jurisdiction text,ordinal int,heading text,body text)
      on conflict (jurisdiction,ordinal) do update set heading=excluded.heading, body=excluded.body,
        embedding=case when c.body=excluded.body then c.embedding end`,
      law,
    )
    await bulk(
      `insert into psychnet.statute_citations (jurisdiction,ordinal,source_id)
      select jurisdiction,ordinal,unnest(sources) from jsonb_to_recordset($1) as x(jurisdiction text,ordinal int,sources text[])`,
      law,
    )
    await bulk(
      `insert into psychnet.bills (id,jurisdiction,number,title,status,as_of,url,excerpt,summary)
      select * from jsonb_to_recordset($1) as x(id text,code text,number text,title text,status text,"asOf" date,url text,text text,summary text[])
      on conflict (id) do update set jurisdiction=excluded.jurisdiction, number=excluded.number,
        title=excluded.title, status=excluded.status, as_of=excluded.as_of, url=excluded.url,
        excerpt=excluded.excerpt, summary=excluded.summary`,
      bills,
    )
    await query('COMMIT')
  } catch (error) {
    await query('ROLLBACK')
    throw error
  }
}

async function main(args: string[]) {
  if (args.length && (args.length !== 1 || args[0] !== '--postgres')) {
    throw new InputError('Usage: npm run seed [-- --postgres]')
  }
  const data = validateSeed()
  const stateCount = data.policies.filter((p) => p.code !== 'US').length
  const chunkCount = data.studies.reduce((n, s) => n + s.chunks.length, 0)
  console.log(
    'Validated offline library:',
    data.compounds.length,
    'compounds,',
    data.studies.length,
    'science sources,',
    chunkCount,
    'science passages,',
    stateCount,
    'states,',
    data.policies.length,
    'total jurisdictions,',
    data.bills.length,
    'bills. All local citations resolve.',
  )
  if (!args.length) return

  const connectionString = process.env.DATABASE_URL
  const target = connectionString && URL.canParse(connectionString) ? new URL(connectionString) : null
  if (
    !target ||
    !/^postgres(ql)?:$/.test(target.protocol) ||
    !target.hostname ||
    target.pathname.length < 2
  ) {
    throw new InputError(
      'Set a PostgreSQL DATABASE_URL with an explicit host and database in the shell to use --postgres.',
    )
  }
  const { Client } = await import('pg')
  const client = new Client({ connectionString, connectionTimeoutMillis: 10000 })
  try {
    await client.connect()
    await seedPostgres((sql, params) => client.query(sql, params), data)
    console.log('Committed reviewed content to the psychnet schema.')
  } finally {
    await client.end()
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    if (error instanceof z.ZodError)
      console.error('Invalid fields:', error.issues.map((i) => i.path.join('.')).join(', '))
    else if (error instanceof InputError) console.error(error.message)
    // Connection errors can include the entire connection string. Only print a safe SQLSTATE.
    else {
      const code = (error as { code?: string })?.code
      console.error(
        'Database seed failed. Check schema.sql and the connection settings.',
        code && /^[0-9A-Z]{5}$/.test(code) ? code : '',
      )
    }
    process.exitCode = 1
  })
}
