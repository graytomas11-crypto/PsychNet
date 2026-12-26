import { PGlite } from '@electric-sql/pglite'
import { vector } from '@electric-sql/pglite-pgvector'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { seedPostgres, validateSeed } from '../scripts/seed'
const ddl = readFileSync('schema.sql', 'utf8')
const db = new PGlite({ extensions: { vector } })
const query = (sql: string, values?: unknown[]) => db.query(sql, values)
async function first(sql: string, values?: unknown[]) {
  const { rows } = await query(sql, values)
  return rows[0] as Record<string, unknown>
}
async function main() {
  const data = validateSeed()
  const bad = (f: (x: typeof data) => void) => {
    const copy = structuredClone(data)
    f(copy)
    assert.throws(() => validateSeed(copy))
  }
  bad((x) => (x.studies[0].url = 'http://bad.host'))
  bad((x) => (x.policies[0].summarySources = ['ca-schedule']))
  bad((x) => (x.policies[0].sections[0].claims[0].sources = []))
  bad((x) => (x.compounds[0].summarySources = [x.studies.find((s) => s.compounds[0] === 'mdma')!.id]))
  bad((x) => x.bills[0].summary.pop())
  bad((x) => (x.studies[0].compounds = ['unknown']))
  bad((x) => (x.bills[0].code = 'XX'))
  bad((x) => (x.studies[0].url = x.studies[1].url))
  bad((x) => (x.policies[0].reviewed = '2026-02-31'))
  console.log('9 invalid seed cases rejected')
  await db.exec('create schema extensions; create extension vector with schema extensions')
  await db.exec(ddl)
  await db.exec(ddl)
  await db.exec('set search_path=psychnet,extensions,public;')
  await seedPostgres(query, data)
  const counts: Record<string, number> = {
    compounds: data.compounds.length,
    studies: data.studies.length,
    jurisdictions: data.policies.length,
    statutes: data.policies.flatMap((p) => p.sources).length,
    bills: data.bills.length,
    study_compounds: data.studies.flatMap((s) => s.compounds).length,
    study_chunks: data.studies.flatMap((s) => s.chunks).length,
    statute_chunks: data.policies.flatMap((p) => [p.summary, ...p.sections.flatMap((s) => s.claims)])
      .length,
    statute_citations: data.policies.flatMap((p) => [
      ...p.summarySources,
      ...p.sections.flatMap((s) => s.claims.flatMap((c) => c.sources)),
    ]).length,
  }
  const verify = async () => {
    for (const table of Object.keys(counts))
      assert.equal((await first('select count(*)::int n from psychnet.' + table)).n, counts[table])
    for (const s of data.studies) {
      const { rows } = await query(
        'select body as text,tags from study_chunks where study_id=$1 order by ordinal',
        [s.id],
      )
      assert.deepEqual(rows, s.chunks)
    }
    for (const p of data.policies) {
      const { rows } = await query(
        `select heading,body,array_agg(source_id order by source_id) as sources from statute_chunks
        join statute_citations using(jurisdiction,ordinal) where jurisdiction=$1 group by ordinal,heading,body order by ordinal`,
        [p.code],
      )
      assert.deepEqual(rows, [
        { heading: 'Summary', body: p.summary, sources: [...p.summarySources].sort() },
        ...p.sections.flatMap((section) =>
          section.claims.map((c) => ({
            heading: section.title,
            body: c.text,
            sources: [...c.sources].sort(),
          })),
        ),
      ])
    }
    for (const b of data.bills) {
      const row = await first(
        `select id,jurisdiction as code,number,title,status,as_of::text as "asOf",url,excerpt as "text",summary from bills where id=$1`,
        [b.id],
      )
      assert.deepEqual(row, b)
    }
    for (const c of data.compounds) {
      const row = await first(
        'select slug,name,category,summary,summary_sources as "summarySources",sections from compounds where slug=$1',
        [c.slug],
      )
      assert.deepEqual(row, c)
    }
  }
  await verify()
  console.log('Round-trip counts', counts)
  const token = JSON.stringify([1, ...Array(1535).fill(0)])
  const id = data.studies[0].id
  await query('update study_chunks set embedding=$1 where study_id=$2 and ordinal=1', [token, id])
  await query('update statute_chunks set embedding=$1 where jurisdiction=$2 and ordinal=0', [
    token,
    data.policies[0].code,
  ])
  await seedPostgres(query, data)
  await verify()
  for (const table of ['study_chunks', 'statute_chunks']) {
    assert.deepEqual(
      await first(
        'select vector_dims(embedding) as n, embedding <=> $1 as distance from ' +
          table +
          ' where embedding is not null order by embedding <=> $1 limit 1',
        [token],
      ),
      { n: 1536, distance: 0 },
    )
    await assert.rejects(
      query('update ' + table + " set embedding='[1,2]' where embedding is not null"),
      /1536/,
    )
  }
  console.log('Reseeding, dimension checks, cosine similarity and retaining unchanged embeddings passed')
  const updated = structuredClone(data)
  updated.studies[0].chunks[0].text = 'Test update'
  updated.studies[0].chunks.pop()
  updated.policies[0].summary = 'Changed summary'
  updated.policies[0].sections.pop()
  await assert.rejects(
    seedPostgres(async (sql, params) => {
      if (sql.includes('insert into psychnet.bills')) return query('select 1/0')
      return query(sql, params)
    }, updated),
    /division by zero/,
  )
  await verify()
  console.log('Rollback after a late database failure passed')
  await seedPostgres(query, updated)
  for (const table of ['study_chunks', 'statute_chunks']) {
    assert.equal(
      (await first('select count(*)::int n from ' + table + ' where embedding is not null')).n,
      0,
    )
    assert.equal((await first('select count(*)::int n from ' + table)).n, counts[table] - 1)
  }
  console.log('Changed text invalidates vectors and removed passages disappear')
  assert.equal(
    (await first("select count(*)::int as n from pg_tables where schemaname='psychnet' and rowsecurity"))
      .n,
    9,
  )
  await db.exec(
    'create role test_reader nologin; grant usage on schema psychnet to test_reader; grant select,insert on all tables in schema psychnet to test_reader; set role test_reader;',
  )
  for (const table of Object.keys(counts))
    assert.equal((await first('select count(*)::int n from psychnet.' + table)).n, 0)
  await assert.rejects(
    query("insert into psychnet.jurisdictions values ('XX','Fake','prohibited',CURRENT_DATE)"),
    /row-level security/,
  )
  console.log('RLS denied reads and insert for nonowner with explicit grants')
}
main()
  .catch((e) => {
    console.error(e.message, e.code, e.stack?.slice(0, 1200))
    process.exitCode = 1
  })
  .finally(() => db.close())
