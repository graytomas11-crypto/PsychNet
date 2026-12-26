-- Run once as the owner of an empty PsychNet database, or reapply to the same schema.
-- pgvector may already be installed in Supabase's extensions schema.
begin;
create extension if not exists vector with schema public;
set local search_path = pg_catalog, extensions, public;
create schema if not exists psychnet;
revoke all on schema psychnet from public;

create table if not exists psychnet.compounds (
  slug text primary key,
  name text not null,
  category text not null,
  summary text not null,
  summary_sources text[] not null check (cardinality(summary_sources) > 0),
  sections jsonb not null check (jsonb_typeof(sections) = 'array')
);

-- The abstract is an editorial digest, never the unreviewed source file.
create table if not exists psychnet.studies (
  id text primary key,
  title text not null,
  url text unique not null check (url like 'https://%'),
  venue text not null,
  year integer not null check (year >= 1700),
  kind text not null check (kind in ('study', 'review', 'regulatory')),
  abstract text not null
);

create table if not exists psychnet.study_compounds (
  study_id text references psychnet.studies on delete cascade,
  compound_slug text references psychnet.compounds,
  primary key (study_id, compound_slug)
);

create table if not exists psychnet.study_chunks (
  study_id text references psychnet.studies on delete cascade,
  ordinal integer check (ordinal > 0),
  body text not null,
  tags text[] not null,
  embedding vector(1536),
  primary key (study_id, ordinal)
);

create table if not exists psychnet.jurisdictions (
  code text primary key check (code ~ '^[A-Z]{2}$'),
  name text not null,
  tier text not null check (tier in ('regulated','municipal','prohibited','legislation','enacted')),
  reviewed_on date not null
);

-- Source records can also be official rules, local resolutions or agency guidance.
create table if not exists psychnet.statutes (
  jurisdiction text references psychnet.jurisdictions on delete cascade,
  id text,
  title text not null,
  url text not null check (url like 'https://%'),
  primary key (jurisdiction, id)
);

-- Position zero is the profile summary. Subsequent positions are reviewed claims.
create table if not exists psychnet.statute_chunks (
  jurisdiction text references psychnet.jurisdictions on delete cascade,
  ordinal integer check (ordinal >= 0),
  heading text not null,
  body text not null,
  embedding vector(1536),
  primary key (jurisdiction, ordinal)
);

-- One policy statement can be supported by multiple sources in its own jurisdiction.
create table if not exists psychnet.statute_citations (
  jurisdiction text,
  ordinal integer,
  source_id text,
  primary key (jurisdiction, ordinal, source_id),
  foreign key (jurisdiction, ordinal) references psychnet.statute_chunks on delete cascade,
  foreign key (jurisdiction, source_id) references psychnet.statutes
);

create table if not exists psychnet.bills (
  id text primary key,
  jurisdiction text not null references psychnet.jurisdictions,
  number text not null,
  title text not null,
  status text not null,
  as_of date not null,
  url text not null check (url like 'https://%'),
  excerpt text not null,
  summary text[] not null check (cardinality(summary) = 3)
);

create index if not exists study_compounds_slug on psychnet.study_compounds (compound_slug);
create index if not exists bills_jurisdiction on psychnet.bills (jurisdiction);
create index if not exists study_cosine on psychnet.study_chunks
  using hnsw (embedding vector_cosine_ops) where embedding is not null;
create index if not exists statute_cosine on psychnet.statute_chunks
  using hnsw (embedding vector_cosine_ops) where embedding is not null;

-- Default deny. This optional mirror has no direct browser access or public RPC.
alter table psychnet.compounds enable row level security;
alter table psychnet.studies enable row level security;
alter table psychnet.study_compounds enable row level security;
alter table psychnet.study_chunks enable row level security;
alter table psychnet.jurisdictions enable row level security;
alter table psychnet.statutes enable row level security;
alter table psychnet.statute_chunks enable row level security;
alter table psychnet.statute_citations enable row level security;
alter table psychnet.bills enable row level security;
revoke all on all tables in schema psychnet from public;
commit;
