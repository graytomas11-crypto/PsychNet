# PsychNet

[Open PsychNet](https://graytomas11-crypto.github.io/PsychNet/) · [Policy tracker](https://graytomas11-crypto.github.io/PsychNet/policy/) · [Civic action](https://graytomas11-crypto.github.io/PsychNet/civic/)

PsychNet is a public-facing, open-source reference app for psychedelic research, U.S. psilocybin policy and individual civic outreach. It provides educational and civic information only. It does not provide medical or legal advice.

The [public site](https://graytomas11-crypto.github.io/PsychNet/) offers generative AI on your device and looks up elected officials from public sources. Ask a question such as **MDMA for PTSD**, or enter **97201** in [Civic Action](https://graytomas11-crypto.github.io/PsychNet/civic/). Verify district boundaries and officeholders before contacting anyone. The application never sends mail or makes calls.

### How the live edition works

Select **Enable generative AI** on [Science Explorer](https://graytomas11-crypto.github.io/PsychNet/), the [Bill simplifier](https://graytomas11-crypto.github.io/PsychNet/policy/#bills) or [Civic Action](https://graytomas11-crypto.github.io/PsychNet/civic/). Wait for **Qwen2.5** to appear before submitting. The result identifies the method actually used.

- **Generative mode.** A single opt-in downloads the [Qwen2.5 0.5B Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/tree/9217f5db79a29953eb74d5343926648285ec7e67) Q4_0 file from Hugging Face (429 MB) and [wllama](https://github.com/ngxson/wllama) from the site (about 10 MB). The app verifies the model size and SHA-256 digest before running it with WebAssembly. The browser can store the file in origin-private storage. Select **Remove model** to unload it and delete its local copy. Private browsing, storage quotas, WebAssembly features, RAM and slow connections can limit availability. Reloading checks an existing local file without automatically starting another large download.
- **Research.** [TinyBERT](https://huggingface.co/cross-encoder/ms-marco-TinyBERT-L2-v2) ranks retrieved passages. Qwen writes a finding for each using a grammar built from reviewed, compatible phrases tied to the exact study digest. The app validates all segments and source order, then attaches the original citation links. New studies need matching reviewed language in `lib/ai/evidence.ts` before generative mode can use them. Unsupported questions abstain.
- **Bills.** The model rewrites three selected provisions using source-preserving language options. For known excerpts it starts from reviewed summaries. For custom text, three eligible clauses of at most 300 characters each and 610 combined are needed. Checks protect actors, dates and negations. Long, unsupported or unchanged outputs fall back to basic mode. Check the original text for omitted provisions. Pasted text alone cannot establish legislative status.
- **Civic drafts.** Qwen writes the request and follow-up question using office level, issue, optional committee and the resident’s concern. The app adds recipient, district, signature and personal note locally. Check every draft before use. The app does not submit messages.
- **Privacy and fallback.** The download host receives a file request. Prompts, bill text, names and notes stay in the browser on the public site. The lighter mode downloads up to 20 MB of ranking assets from the site. If generation fails, results can show TinyBERT, local search, simplified clauses, a reviewed excerpt or a template. These methods have different coverage and can miss important context.
- **ZIP lookup.** The browser resolves a ZIP locally and sends area coordinates to [Census TIGERweb](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Legislative/MapServer). It matches district records to the [Congress Legislators roster](https://github.com/unitedstates/congress-legislators), [Open States](https://github.com/openstates/people) and its indexed mayor records. GitHub receives asset and public roster requests, which may reveal an approximate area or office. [GitHub Pages logs request information](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection). ZIP points cannot identify a household's district reliably. Results can be partial or stale, especially after elections. Missing offices can be entered manually.
- **Coverage and refresh.** State candidates come from the [Open States bulk roster](https://open.pluralpolicy.com/data/legislator-csv/) for all 50 states and DC. The browser checks individual live roles. A network outage can show a dated state snapshot up to 30 days old. Removed records or mismatched roles are excluded. Refresh candidate names, terms and office contacts with `npx tsx scripts/refresh-officials.ts` before release and after office changes. Review changes to `public/officials/`. Local matches require an indexed city, a matching incorporated place and a current mayor role. See `lib/civic/local.ts` for the separate municipal index refresh. Rebuild and publish after refreshing.
- **Hosting.** GitHub Pages serves static files. The live build requires no credentials, subscription, inference service or metered backend. GitHub Pages [usage limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) and public data service availability apply.

The Next.js server edition below supports optional external integrations.

## Run locally

Use Node.js 22.13 or later and npm. Run these commands from the folder containing `package.json`.

```sh
npm ci
npm run seed
npm run dev -- --hostname 127.0.0.1
```

Open [localhost:3000](http://localhost:3000). The included JSON is ready for use. The seed command validates the files without contacting a database. You can skip the command when simply trying the app. No account, API key or external model is needed.

Try **MDMA for PTSD**, follow a numbered source, then ask about a condition outside the collection. Open the Oregon policy page by entering **97201**. Export a PDF and use it offline. In Civic Action, the unconfigured local server displays fictional samples. You can also enter a verified office manually.

## Scope of the first edition

| Area | Included |
| --- | --- |
| Compound profiles | Psilocybin, MDMA, LSD, ketamine, ibogaine, DMT and mescaline. Each profile covers pharmacology, trial evidence, targets and risks. |
| Research | 23 primary papers, 8 reviews and 3 FDA documents. The 50 searchable passages and abstract digests are original summaries. The linked records contain the published material. |
| Policy | Dated psilocybin profiles for CA, CO, ID, MI, NM, NY and OR plus a federal baseline. All 50 states and DC are selectable. The other jurisdictions explicitly display federal information only. |
| Legislation | Four reviewed excerpts with three-point summaries and status as of December 25, 2026. Edited text loses its preassigned status. |
| Civic tools | Five topics, two formats, editable drafts, copy and mailto. A ZIP is an approximate area. Confirm the district and official before use. |
| Offline use | Download a one-page US Letter PDF from each compound or policy page. The downloaded document works offline. Source links require a connection. The integrated API version requires a Next.js server. |

The legal profiles are an editorial snapshot. A municipality’s enforcement priorities can differ from state law. An enacted program may still be in implementation. New Mexico’s [signed act, section 7(C)](https://www.nmlegis.gov/Sessions/25%20Regular/final/SB0219.pdf#page=6) and the [legislative briefing](https://www.nmlegis.gov/handouts/LHHS%20101926%20Item%205%20Psychedelic%20Therapy.pdf#page=5) illustrate why the app distinguishes a rollout goal from confirmed availability. Check the linked records for changes.

## Code map

- `app/` holds the Next.js App Router pages and API route handlers. Secret-bearing API calls run on the server. The public build handles model inference in the browser.
- `components/` contains the accessible map and equivalent state picker, research question form, compound grid and list, saved profiles, source filters, bill reader and outreach editor.
- `lib/rag/` normalizes English synonyms, matches topic tags and ranks curated passages. `lib/safety.ts` and `lib/llm.ts` implement shared safety rules and OpenAI-compatible chat completions.
- `lib/civic/` implements the ZIP index, OpenStates adapter, directory links, draft validation and mailto builder. `lib/bills.ts` handles bill text and LegiScan metadata. `lib/brief.ts` renders linked PDFs with pdf-lib.
- `data/` holds the reviewed library, state geometry, structures and postal indexes. `scripts/` contains the ingestion and optional PostgreSQL workflows. `schema.sql` defines nine tables and vector indexes.
- `tests/` contains unit and HTTP handler checks, a disposable in-memory database test and the production browser suite.

The interface uses React, TypeScript, Tailwind CSS, Lucide, self-hosted DM Sans, Space Grotesk, IBM Plex Mono and Source Serif 4. Bookmarks persist in local storage on the current device. The service has no account system, delivery queue or analytics integration.

## Optional configuration

Copy `.env.example` to `.env.local` only if enabling integrations. Restart Next.js after changing the file. Never commit secrets or prefix them with `NEXT_PUBLIC_`. The command-line scripts read shell variables separately.

| Variable | How it is used |
| --- | --- |
| `LLM_BASE_URL` | API root ending in `/v1`, without `/chat/completions`. HTTPS is required outside loopback. |
| `LLM_MODEL` | Exact deployed or installed model ID. Set both the model and the base URL to enable calls. |
| `LLM_API_KEY` | Optional server-side bearer token. It can stay empty for a local service that allows unauthenticated requests. |
| `OPENSTATES_API_KEY` | Enables a best-effort [OpenStates v3](https://v3.openstates.org/docs) lookup from a ZIP area point. Committee data is used only when a person ID matches. Missing levels, including local offices, are labeled samples. |
| `LEGISCAN_API_KEY` | Enables [getBill](https://legiscan.com/documentation/legiscan) metadata lookup by numeric bill ID for pasted text. Records may be cached for three hours. Check that the supplied ID corresponds to the excerpt. |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Reserved placeholders for an optional Supabase client. The running app uses local JSON. No anonymous access to the private mirror is granted. |
| `DATABASE_URL` | PostgreSQL owner connection for the explicit CLI seed command only. |
| `NCBI_EMAIL`, `NCBI_API_KEY` | Optional shell variables for the PubMed staging CLI. |

For a locally running OpenAI-compatible endpoint, set `LLM_BASE_URL=http://127.0.0.1:11434/v1` and set `LLM_MODEL` to an installed model name. For vLLM, Together or Fireworks, use the API root and model ID from the service operator. Verify support for [chat completions](https://platform.openai.com/docs/api-reference/chat/create) and structured JSON responses. External providers can charge for usage. A remote server's loopback points to that server.

## How evidence and safeguards work

1. A shared English intent filter runs before model-based drafting, research search and analysis of custom bills. Every model request includes a hardcoded refusal instruction covering acquisition, purchasing, manufacture, extraction and personalized dosing. Treat these controls as defense in depth. They can miss novel wording or reject legitimate education questions.
2. Research retrieval uses the checked-in PubMed and FDA digests. It abstains for unsupported subjects. An optional model selects up to three passage indices from the candidate list. The application reconstructs answers and URLs exclusively from stored entries. Invalid output falls back to local ranking. An empty selection abstains. The search can miss synonyms and return only partial information. It is not a systematic review.
3. Stored bill excerpts use editorial summaries. For other text the model must provide three bullets with matching source spans. A literal quote check cannot verify the full interpretation. The local fallback selects clauses, translates common legal terms and flags missing context. It never infers passage or committee action from text alone.
4. Civic drafting keeps names of constituents and personal notes in browser memory. Only the recipient's public office data, issue and format go to the draft API. A model may draft a request and follow-up question within a fixed structure. Invalid responses use a template. The clipboard and mailto actions require a user gesture. Sample addresses are always empty. Nothing is sent automatically.
5. A configured provider can receive the research question, candidate passages, public office fields or pasted bill text. Omit private information. OpenStates can receive approximate coordinates. LegiScan can receive the bill identifier. Protect proxy logs from request bodies, authorization headers and provider URLs with query credentials.

## Server API quick reference

All POST endpoints accept JSON. A GET on `/api/facts/psilocybin` or `/api/facts/OR` returns a PDF attachment.

| Route | Example request |
| --- | --- |
| `POST /api/ask` | `{"question":"What are the cardiac risks of ibogaine?"}` |
| `POST /api/bills` | `{"text":"The board shall meet annually. It shall publish minutes. It may hold hearings."}` with optional string `id` for LegiScan |
| `POST /api/representatives` | `{"zip":"97201"}` |
| `POST /api/draft` | `{"office":{"level":"State","name":"Senator Jules Linden","district":"OR Senate District 12","committee":"Health and Human Services"},"angle":"Veteran mental health","format":"email"}` |

Questions are limited to 480 characters and bill excerpts to 16,000. Draft formats are `email` and `phone`. See `lib/civic/shared.ts` for the angle list. The client substitutes the name and detail markers after receiving a draft.

## Maintain the library

- **New PubMed records** — Follow the [review and ingestion guide](scripts/PUBMED.md). For example, run `npm run ingest -- 34743319`, review the privately staged abstract, fill in the digest and tagged statements, then run `npm run ingest -- --approve review/34743319.reviewed.json`. Staging alone never adds a paper to public search. Keep raw abstracts out of release bundles.
- **Compound or policy changes** — Update each claim with direct source IDs. Check dates, jurisdiction, limitations, legislative version and links. Keep the review date accurate. Verify the one-page PDF still fits. The check suite detects broken internal references, not medical or legal errors.
- **State law** — Add a two-letter code and its sources to `data/policies.json`. Keep separate possession, facilitation and spore/cultivation sections. Use the tier keys in `lib/tiers.ts`. An unreviewed state falls back to the federal profile automatically. Each bill entry needs an official URL, date, excerpt, status and three neutral points.
- **Optional database** — Follow the [PostgreSQL and Supabase guide](scripts/DATABASE.md). Apply `schema.sql` as the intended owner, set `DATABASE_URL` in the shell and run `npm run seed -- --postgres`. Repeated imports synchronize the included records. Embeddings are nullable and no paid embedding calls occur. The mirror is ready for a separate vector retrieval integration.
- **ZIP refresh** — See [postal data credits and rebuild instructions](data/zip-LICENSE.md).

## Verification and deployment

Run from a clean install. The browser suite starts a production server on loopback port 3417. Install its Chromium build once with `npx playwright install chromium` or use installed Chrome by setting `PLAYWRIGHT_CHANNEL=chrome` for the final command.

```sh
npm ci
npm run seed
npm run lint
npm run typecheck
npm test
npm run test:db
npm run build
npm run test:e2e
```

The database test uses disposable PGlite with pgvector and synthetic vectors. It never reads `DATABASE_URL`. Browser tests exercise searches, citation targets, bookmarking, map and ZIP access, downloads, draft privacy, copying, phone scripts, issue filters, mobile layouts and selected axe accessibility checks. They inspect mailto links without launching the email client. The default server and offline Pages checks disable external providers. The separate live checks use real model inference and public directory reads.

### Publish or preview the static edition

After the checks above, run `npm run build:pages`. This uses the Next.js [static export](https://nextjs.org/docs/app/guides/static-exports) with the project path `/PsychNet`, renders the policy and compound pages, and builds linked PDFs for all profiles. For a renamed repository use `npm run build:pages -- /YourRepo`. This replaces the local Next build, so rerun `npm run build` before starting the Node edition again.

Serve `out/` at the matching project path. One local option on macOS or Linux is to create a temporary directory containing a symlink named PsychNet to that output.

```sh
preview=$(mktemp -d)
ln -s "$PWD/out" "$preview/PsychNet"
python3 -m http.server --bind 127.0.0.1 --directory "$preview" 3456
```

In a second terminal at the project root run `PAGES_URL=http://127.0.0.1:3456/PsychNet/ npm run test:e2e`. This offline edition rejects external requests and HTTP writes during testing. It uses a sample directory.

### Build and verify the live edition

Keep the preview server running. After the default checks pass, run the following commands.

```sh
npm run build:live
LIVE_PAGES=1 PAGES_URL=http://127.0.0.1:3456/PsychNet/ npm run test:e2e
```

To include the full generative smoke test in a clean Chrome profile, add `LIVE_GENERATION=1`. This explicitly downloads and runs the real model. The browser test checks generation, exact source URLs, the refusal path, three bill bullets, a personalized unsent draft, and model removal. If local storage is available it also checks cache reuse after reload.

```sh
PLAYWRIGHT_CHANNEL=chrome LIVE_GENERATION=1 LIVE_PAGES=1 PAGES_URL=https://graytomas11-crypto.github.io/PsychNet/ npm run test:e2e
```

The live checks permit read-only requests to specific Census and public roster URLs. They exercise real inference, citations, a representative lookup, draft creation, a blocked model and unavailable directories. They also check for unexpected network requests. After publishing, verify the public deployment with `LIVE_PAGES=1 PAGES_URL=https://graytomas11-crypto.github.io/PsychNet/ npm run test:e2e`. Office changes or provider outages can require reviewing the expected results.

The public project uses [GitHub Pages branch publishing](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site). Publish only the contents of `out/`, including `.nojekyll`, at the root of the separate `gh-pages` branch. Keep source code on `main`. Changing `main` alone does not publish a new website. Review the output and verify the live URL after each release. To roll back, revert the relevant deployment commit on `gh-pages`.

### Deploy the optional server edition

For a [Next.js Node deployment](https://nextjs.org/docs/app/getting-started/deploying), prepare these checks on a staging host. Supply the server environment through the host's secret manager. Run `npm start -- --hostname 127.0.0.1 --port 3000` behind an HTTPS reverse proxy on that host. A managed Next.js provider can run the same build and supply the Node runtime. Use this option for live server integrations and HTTP API access.

Before opening access, set rate limits and body-size limits upstream, cap provider spend, review privacy notices and service terms, check individual laws and source updates, and test the configured providers in staging. Verify keyboard navigation and assistive technology on target devices. Confirm the notice, refusal paths, unreviewed-state message, sample recipients, citations and PDF links on the deployed origin. Keep a prior build for rollback.

## Licensing and credits

Original project code is under the [MIT license](LICENSE). See the [bundled third-party notices](public/third-party-notices.txt). Third-party publications, regulatory documents and legislative materials retain their own rights. See [NCBI policies](https://www.ncbi.nlm.nih.gov/home/about/policies/). No copied full-text papers are distributed.

- [GeoNames postal data](https://www.geonames.org/) was filtered and rearranged under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- U.S. boundaries use a simplified Albers projection derived from [U.S. Atlas](https://github.com/topojson/us-atlas) and U.S. Census data. The [license notice](data/us-atlas-LICENSE.txt) is included.
- Molecular diagrams were rendered with RDKit from [PubChem](https://pubchem.ncbi.nlm.nih.gov/docs/pug-rest) structure records linked in `data/structures.json`. The decorative [botanical illustration](public/field-study-silver.png) was generated with the built-in imagegen tool using [this prompt](ARTWORK.md). It is unsuitable for species identification.
- Fontsource distributes both fonts under the SIL Open Font License. Lucide and other packages retain their respective licenses.

- The [TinyBERT checkpoint and vocabulary](https://huggingface.co/cross-encoder/ms-marco-TinyBERT-L2-v2/tree/81d1926f67cb8eee2c2be17ca9f793c7c3bd20cc) use the [Apache 2.0 license](data/ai/LICENSE). The build verifies both assets. The ONNX file is the original quantized `model_qint8_arm64.onnx` renamed to `tinybert.onnx`. ONNX Runtime Web uses the [MIT license](data/ai/onnxruntime-LICENSE).
- The public state and city indexes are derived from [Open States People](https://github.com/openstates/people) under CC0.
- Qwen model weights are downloaded directly from the [upstream model repository](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF). The repository distributes the inference code and model identifier. The original weights remain on Hugging Face.
