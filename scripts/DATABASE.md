# Optional PostgreSQL mirror

The application reads the reviewed JSON in `data/`. To validate that library without making a network request, run this from the project root.

```sh
npm run seed
```

This checks document shapes, unique identifiers, HTTPS links, matching PubMed IDs, compound and jurisdiction references, required sections, local citation targets and three bullets per bill. It cannot establish whether the linked evidence supports a claim. Review the original sources before approving changes.

## Create the mirror

1. Select a dedicated database with [pgvector](https://github.com/pgvector/pgvector) 0.5 or newer available. Confirm the database and owner before running SQL. For [Supabase](https://supabase.com/docs/guides/database/extensions/pgvector), the existing extension may live in the `extensions` schema.
2. Run [schema.sql](../schema.sql) in the database SQL console as the intended owner. It creates the vector extension if needed and the `psychnet` schema. Reapplying it preserves an existing matching schema. Review migrations separately if table shapes change.
3. Supply a PostgreSQL connection URL for the same owner and database through the shell variable `DATABASE_URL`. Use a trusted secret store and require verified TLS for remote connections. This CLI reads the shell environment only. Leave the URL out of source control and client bundles.
4. Run the explicit import from the project root.

```sh
npm run seed -- --postgres
```

The import uses one transaction. It upserts records by ID and synchronizes the passages, source mappings and citations of included records. Editing one of those passages clears its vector. Unchanged text keeps its vector. Removing an entire top-level entry from JSON leaves the existing database entry intact. Review any retirements or deletions separately.

The owner can check coverage with the following query.

```sql
select
  (select count(*) from psychnet.compounds) as compounds,
  (select count(*) from psychnet.studies) as science_sources,
  (select count(*) from psychnet.study_chunks) as science_passages,
  (select count(*) from psychnet.jurisdictions) as jurisdictions,
  (select count(*) from psychnet.statutes) as policy_sources,
  (select count(*) from psychnet.statute_chunks) as policy_passages,
  (select count(*) from psychnet.bills) as bills;
```

All nine tables have [row-level security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) enabled with no public policies. Database owners and privileged roles can still access them. Keep the schema private. The anonymous Supabase key cannot run this seed.

## Semantic search

Both passage tables include nullable 1,536-dimensional embeddings and cosine HNSW indexes. The seed leaves new vectors empty and makes no model requests. The default app continues to retrieve from local JSON after import.

For a future server-side integration, embed only reviewed `body` text, and use the same embedding model for each query. Rebuild all embeddings if changing models. A parameterized lookup with a bound query vector can return the original citation together with each result. Include the installation schema of pgvector in the trusted connection search path.

```sql
select c.body, s.id, s.title, s.url
from psychnet.study_chunks c
join psychnet.studies s on s.id = c.study_id
where c.embedding is not null
order by c.embedding <=> $1::vector(1536)
limit 5;
```

For policy passages, filter by jurisdiction first. Join `statute_chunks` to `statute_citations` on `(jurisdiction, ordinal)`, then to `statutes` on jurisdiction and source ID. Return every associated source. These passages are reviewed summaries of statutes, rules and agency guidance. The bill records contain short excerpts and links to the official legislative records.
