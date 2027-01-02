# PsychNet

[![Daily refresh and browser checks](https://github.com/graytomas11-crypto/PsychNet/actions/workflows/refresh.yml/badge.svg?branch=main&event=schedule)](https://github.com/graytomas11-crypto/PsychNet/actions/workflows/refresh.yml?query=event%3Aschedule) · [Browser check history](https://github.com/graytomas11-crypto/PsychNet/actions/workflows/refresh.yml) · [Open verification alerts](https://github.com/graytomas11-crypto/PsychNet/issues?q=is%3Aopen+is%3Aissue+author%3Aapp%2Fgithub-actions)

[Open PsychNet](https://graytomas11-crypto.github.io/PsychNet/) · [Daily updates](https://graytomas11-crypto.github.io/PsychNet/updates/) · [Policy tracker](https://graytomas11-crypto.github.io/PsychNet/policy/) · [Civic action](https://graytomas11-crypto.github.io/PsychNet/civic/)

PsychNet is an open-source reference app for psychedelic research, U.S. law and legislation, and individual civic outreach. It tracks 10 compounds and monitors public records across all 50 states. It provides educational and civic information only. It does not provide medical or legal advice.

The [public site](https://graytomas11-crypto.github.io/PsychNet/) uses free hosted generation automatically and looks up elected officials from public sources. Ask a question such as **MDMA for PTSD**, or enter **97201** in [Civic Action](https://graytomas11-crypto.github.io/PsychNet/civic/). Verify district boundaries and officeholders before contacting anyone. The application never sends mail or makes calls.

## Daily updates

The [refresh workflow](.github/workflows/refresh.yml) runs from `main` at **09:37 UTC daily** or on manual request. It uses [free standard GitHub Actions runners](https://docs.github.com/en/billing/concepts/product-billing/github-actions) in this public repository. All four sources are free to query without API keys. The workflow validates the combined data and publishes only [`current.json` on `data-live`](https://github.com/graytomas11-crypto/PsychNet/blob/data-live/current.json). Both live sites read the same file without a rebuild. The reviewed Q&A library, policy summaries and PDFs still require editorial updates.

| Feed | What it checks | Limits |
| --- | --- | --- |
| Research | [Europe PMC](https://europepmc.org/RestfulWebService) supplies international PubMed records. PsychNet shows up to 15 recent title matches per compound and checks reviewed papers for corrections, retractions and other notices. | Indexing can lag and dates can be estimates. The feed contains unreviewed citations. Abstracts are used for matching and discarded. |
| State law | The [50-state source list](data/statutes.json) covers statutes, administrative rules and session laws. Agency guides are checked separately. PsychNet checks names and aliases and flags changes to document text. | A page edit can be cosmetic. A missing name cannot establish legality. Cross-references, exceptions, local rules and later amendments may be missed. |
| Federal law | [21 CFR Part 1308](https://www.ecfr.gov/current/title-21/chapter-II/part-1308) is checked by drug name and DEA code. | Ayahuasca links to a possible constituent, DMT. Esketamine links to the ketamine isomer provision. Check rules for the exact preparation. |
| Legislation | [Govbot exports](https://getgovbot.org/download/) cover the 50 states, DC and Congress. PsychNet scans titles and topics, then checks available metadata and selected bill texts. | **Potentially active** means recent procedural activity in an apparently open session. Coverage varies. Check the official history, final text and effective date. |

**Kansas and Texas.** For Kansas, PsychNet checks the Legislature’s [§ 65-4105](https://www.kslegislature.gov/laws/065_000_0000_chapter/065_041_0000_article/065_041_0005_section/065_041_0005_k/) and [§ 65-4109](https://www.kslegislature.gov/laws/065_000_0000_chapter/065_041_0000_article/065_041_0009_section/065_041_0009_k/). If a page is unavailable, it checks the corresponding legislative PDF and then the Revisor’s section. The state texts differ in some wording. The panel identifies the source used and links the other publisher for comparison. Only the section and its legislative history contribute matches. The Texas Legislature publishes [Chapter 481](https://tcss.legis.texas.gov/docs/HS/htm/HS.481.htm) at a [second official address](https://tcss.legis.texas.gov/resources/HS/htm/HS.481.htm). Both readings must pass the same chapter, section and amendment checks. A source switch can flag a text change even without a change in law. If all official formats fail, the prior record keeps its date and the workflow reports the gap.

**Virginia.** PsychNet checks the state's [Schedule I](https://law.lis.virginia.gov/vacode/title54.1/chapter34/section54.1-3446/) and [Schedule III](https://law.lis.virginia.gov/vacode/title54.1/chapter34/section54.1-3450/) sections. If the reading view fails, the [official section service](https://law.lis.virginia.gov/jsonapi/) provides another representation. The section number, schedule, content boundaries, history and expected term must match. Both views have the same publisher. When both are unavailable PsychNet keeps the previous date and flags the section.

**Alaska and Illinois.** PsychNet reads [AS 11.71.150](https://www.akleg.gov/basis/statutes.asp?media=print&secStart=11.71.150&secEnd=11.71.150) and [AS 11.71.170](https://www.akleg.gov/basis/statutes.asp?media=print&secStart=11.71.170&secEnd=11.71.170) from the Alaska Legislature’s print view and [720 ILCS 570/204](https://www.ilga.gov/Documents/legislation/ilcs/documents/072005700K204.htm) and [720 ILCS 570/208](https://www.ilga.gov/Documents/legislation/ilcs/documents/072005700K208.htm) from the Illinois General Assembly. Each section has a separate, dated [Tocqueville Civic Library](https://www.tocquevillelibrary.org/about) copy. The daily job checks the section number, schedule heading, minimum length and final clause or source line. It compares the bodies after removing markup and whitespace. The site counts each provision once. A matching copy confirms text agreement and cannot establish legal currency or applicability.

The state text takes precedence on a difference. A dated library copy used on its own is labeled partial. If it differs from a previously verified official reading, the prior check and date remain visible. For Illinois, `scripts/updates/sectigo-ov-r40.pem` is the public intermediate certificate supplied by the issuer at `crt.sectigo.com/SectigoPublicServerAuthenticationCAOVR40.crt`. Illinois can omit this intermediate from its HTTPS response. The additional chain certificate is restricted to those two URLs and the Illinois possession provision, 720 ILCS 570/402. The client requires a full chain to Node’s built-in roots, hostname and date checks. It makes no system trust changes.

**Source selection.** The updater follows legislative publication indexes in Colorado and Utah, Connecticut eRegulations, the current Indiana Register edition, the Tennessee Secretary of State compilation and New Mexico’s approved rules. It verifies the edition and section before scanning, preserves earlier readings during outages and rejects rollbacks. The edition shown by the Indiana Register can carry the following year’s label. Maryland and New Jersey use their legislatures’ online code sections. The California and Tennessee PDF links follow section page numbers as pagination changes.

**California.** The updater dates the [Board lawbook](https://www.pharmacy.ca.gov/laws_regs/lawbook.pdf) from the revision on the section pages. A new volume can carry a December revision from the preceding year. The updater compares both full sections with the dated Public.Law texts for [§ 11054](https://california.public.law/codes/health_and_safety_code_section_11054) and [§ 11056](https://california.public.law/codes/health_and_safety_code_section_11056). An older or conflicting comparison requires review. If the Board download fails, a validated copy can produce only a dated, retryable partial check. It must agree with any prior verified section and respect the recorded dates. A failed comparison during an outage preserves the last reading and its timestamp. Only the registered Board PDF has a 64 MB download allowance. Other state downloads and extracted text retain the 20 MB limit.

**Publisher failures.** The state downloader logs the source host, final host on redirects, HTTP status when available and the transport failure category. It omits paths, queries, headers and response bodies. The retry jobs keep unresolved checks pending, including when a stale reading improves to a partial reading.

**Mississippi.** The checks link enacted texts to legislative dispositions and inspect regular-session indexes by code section from the act year onward. If the LBO site is unavailable, the updater checks the Legislature’s [bill histories](https://billstatus.ls.state.ms.us/2026/pdf/history/SB/SB2117.xml) and [section indexes](https://billstatus.ls.state.ms.us/2026/pdf/code_sections/041/00290113.xml). A tabled bill needs a separate record showing its final disposition. Missing, conflicting or pending results remain retryable. A missing page cannot establish that there were no measures.

Before the [first Tuesday after the first Monday in January](https://www.legislature.ms.gov/about-the-capitol/public-galleries/), a new year can be excluded only if the [session directory](https://billstatus.ls.state.ms.us/sessions.htm) still identifies the prior year as current and the new session is unlisted. The published note names the checked years and warns about prefilings. From opening day the current session is required. Special sessions and unindexed changes may be missing. The updater does not decide whether a product satisfies federal approval or scheduling conditions. A successful check means a named source was read and passed its validation rules. It cannot establish that every amendment is in force or that a substance is legal.

**Georgia.** [§ 16-13-25](https://www.legis.ga.gov/api/document/docs/default-source/joint-features-document-library/t16-ch12-17-%28v14b%29-pdf.pdf) is checked using the 2025 supplement, the [2026 legislative index](https://www.legis.ga.gov/api/document/docs/default-source/general-statutes/sumdoc2026_finalb6de4f3e-b2e8-49d5-bc38-34c4f39c2207.pdf#page=64), three signed amendments and the governor’s regular and special session lists. The General Assembly supplies the four act PDFs, including the special-session act. Each document must match its legislative identifier and required provisions. The [governor’s list](https://gov.georgia.gov/executive-action/legislation/signed-legislation) remains an independent check, including a fingerprint of all 352 regular-session document paths. A changed list requires review. The monitor extracts the relevant provisions and links the original records. It does not produce a consolidated code.

[Act 476, § 8](https://www.legis.ga.gov/api/legislation/document/20252026/248539#page=6) excepts sections 2 and 3 from the July 1, 2026 general effective date. The site checks lysergide tartrate and crystalline polymorph psilocybin separately. It searches [Drugs@FDA](https://open.fda.gov/apis/drug/drugsfda/download/) product names and monthly FDA reports, DEA rules in the Federal Register since January 2026, current 21 CFR Part 1308 and [21 U.S.C. § 812](https://uscode.house.gov/us/usc/t21/s812/). If the monthly viewer fails, the job checks the [direct FDA product and submission tables](https://www.fda.gov/drugs/drug-approvals-and-databases/drugsfda-data-files) as a second publication of the same database. It checks a known approval, completeness and recency, reports the observed action dates, and preserves earlier alerts. Failed checks of both formats retain the previous reading. The conditions are product-specific. A name match, scheduling change or new rule prompts review. A readable source and a negative search do not prove legal status. No results automatically set an effective date. A missing source, expired dataset or invalid response cannot count as a new successful screen.

**New Mexico.** The [SB 219 record](https://www.nmlegis.gov/Legislation/Legislation?chamber=S&legtype=B&legno=219&year=25), chapter text, 7.35.3 NMAC, legislative session directories, final tables of changes and both 2025 special-session bill collections are checked together. The check covers the medical psilocybin program and § 30-31-6. It excludes tax provisions, prefilings and unindexed changes. Additional session records or inconsistent citations can reopen a notice.

**Agency guidance.** In Alabama, Alaska, Connecticut and Illinois, the legal count uses official rules and statutes. Five agency guides are still checked, linked and searchable under their corresponding laws. Their own dates, edits and direct name matches are shown separately. Guidance terms never count as terms found in legal text. The supplemental copies and guides are excluded from the nationwide legal document count.

**Federal recovery.** The job requests Part 1308 from the eCFR API. On a timeout or invalid response it extracts the same part from [GovInfo’s Title 21 bulk XML](https://www.govinfo.gov/bulkdata/ECFR/title-21). If the title date is available from eCFR, it can also read the full dated eCFR title. Both publishers distribute the same underlying regulation. For GovInfo, the site reports the latest amendment date across the title and the DEA volume’s amendment date if different. Neither the download time nor the HTTP modification date establishes legal currency.

The checks require all five schedules, ten complete records and consistent code and name matches. Editions older than the last successful record, dates 14 days old or more, incomplete readings and conflicting same-date schedules cannot replace verified data. On backup reads the [DEA list by drug code](https://www.deadiversion.usdoj.gov/schedules/orangebook/d_cs_drugcode.pdf) can corroborate eight underlying codes. A detected schedule conflict blocks publication of the new reading. An unavailable list cannot supply a legal edition or replace Part 1308. The Georgia conditional check reads the full part using the same alternate sources.

For an isolated verification, run **Refresh public sources** on main with **verify_federal_backup** enabled. The first job simulates a complete federal outage in its disposable checkout. The retry simulates a failed Part 1308 request and fetches real official data. Only a successful, validated federal reading can publish. Other collections stay unchanged. Scheduled runs never simulate failures.

**Freshness.** Up to two fresh GitHub runners retry incomplete state documents, federal schedules and legislative indexes. For an incomplete bill index, they validate the publisher’s release again. When the export, jurisdiction counts and identifiers agree, only failed bill candidates need new supplemental requests. A changed release or older snapshot without identifiers requires rescanning the affected legislature. Failures retain earlier evidence and a visible notice. Runners respect rate limits and publish improvements only after validation. A failed federal check retains the prior records and check date with a stale label. Visible pages poll every five minutes during recovery and return to hourly checks when current. Each recovery publishes only after validation and keeps all successful check dates intact. Failed checks retain prior records and dates where available. The interface flags partial, unavailable and stale sources, including checks older than 48 hours. On a transient connection failure, the browser can retry the same feed URL twice within its original 12-second deadline. It honors server delays, rejects redirects and validates the response before display. If the live download fails, it uses the last valid copy in memory or the [bundled snapshot](public/updates/). The server edition and default static export use the bundled files. On live sites, **Refresh** retries the published feed. Check [workflow runs](https://github.com/graytomas11-crypto/PsychNet/actions/workflows/refresh.yml) and [data history](https://github.com/graytomas11-crypto/PsychNet/commits/data-live/) for delays. [GitHub can disable schedules after 60 days of repository inactivity](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

**Source checks.** Open [Updates](https://graytomas11-crypto.github.io/PsychNet/updates/) and expand [Source checks](https://graytomas11-crypto.github.io/PsychNet/updates/#source-checks) for the dates and completion counts behind each feed. The panel shows partial and overdue sources separately, links to the browser test history and downloads an audit CSV from the displayed edition. It works with saved snapshots as well as the live feed. The CSV contains no visitor queries, filters or personal details. Dates show when PsychNet retrieved a source. A law may take effect later and bill activity may change between checks. Each visible tab uses one refresh timer and retries on reconnection.

**Privacy.** GitHub receives the visitor’s IP address when serving the shared feed. The request omits credentials and referrer and includes no ZIP, question or filter selections. Filters run locally and can appear in shared page URLs.

### Daily browser verification and alerts

If a source is unavailable, the first recovery runs immediately. When a second recovery is needed, it waits five minutes before checking only the remaining gaps. After recovery, the same workflow queues four independent Chrome jobs. They run one at a time to avoid simultaneous bursts of public directory requests. Each runs all 14 application and five update tests once. One failure never cancels another combination.

| Public site | Saved snapshots | Live comparisons |
| --- | --- | --- |
| [GitHub Pages](https://graytomas11-crypto.github.io/PsychNet/) | 19 checks | 19 checks |
| [ChatGPT Site](https://psychnet.graysontomas.chatgpt.site/PsychNet/) | 19 checks | 19 checks |

Both modes confirm that the browser received the exact final publication, including its check date. The runner allows up to seven minutes for the public cache to catch up. The tests still run if this wait expires. The live mode also compares all 500 state and compound pairs with the feed. A missing, repeated, skipped, substituted or failed case fails the run. Only a complete set of 76 results for one revision can pass. Keep the explicit [list of cases](scripts/ci/cases.mjs) in sync with intentional name changes.

**Temporary homepage errors.** The monitor can repeat a direct homepage GET or bookmark reload after HTTP 408, 425, 429, 500, 502, 503 or 504. It stays on the registered HTTPS homepage, in the same guarded Chrome tab, with up to two additional reads within a 15-second window from the first navigation. The first read retains the normal test timeout. Waits start at one and two seconds. A longer valid `Retry-After` takes precedence. An invalid directive or a delay beyond the remaining window stops recovery.

Redirects, authentication requests, access challenges, browser errors and other HTTP statuses are ineligible. Chrome must load the genuine homepage as HTML with HTTP 200 and the Science Explorer title. Normal assertions, host protections and source checks continue. The job summary logs retry counts and status codes separately. The test runner still allows one execution per named test. This recovery runs in the monitor. A first-time visitor whose browser cannot download the page is still dependent on the hosting service.

On the ChatGPT site, the browser waits for network activity to settle before continuing through the layout checks. A navigation cancellation cannot count as a verified block. The report labels a missing confirmation separately from page errors and unexpected requests.

The [run summary](https://github.com/graytomas11-crypto/PsychNet/actions/workflows/refresh.yml) includes individual results. When a test fails with a 4xx or 5xx document response from the site, the log shows the HTTP status and registered hostname without the response URL or page content. A separate job assigns the repository owner a GitHub issue on failure, including failed updates, incomplete recovery and stale sources. The issue names failed browser cases and links to the affected state law and legislative views. Repeated failures update the same thread until the next healthy full refresh closes it. Delivery outside the [GitHub inbox](https://github.com/notifications) follows the owner's [notification preferences](https://github.com/settings/notifications). If GitHub never starts a scheduled run, the workflow cannot self-report that absence.

To verify without publishing, select **Run workflow** on `main` and choose `check`. Choose `test-alert` to run the same checks and simulate a missing report on a copy of a successful result. The test creates a clearly marked notification and closes it. Neither choice writes to `data-live`. The default `refresh` updates the four feeds. The federal backup rehearsal applies only to `refresh`.

Verification uses standard Ubuntu runners on this public repository. The browser jobs have read-only repository access. Only the report job can manage issues. The jobs upload no browser artifacts, use no stored notification credentials and never invoke hosted AI or send draft messages. The GitHub issue contains only fixed status labels, test names, counts, timestamps and links. Run the [local read-only commands](#read-only-checks-on-both-public-hosts) to investigate a specific failure.

## How the live edition works

Hosted AI is on by default. Simply submit a question in [Science Explorer](https://graytomas11-crypto.github.io/PsychNet/), choose [Summarize bill](https://graytomas11-crypto.github.io/PsychNet/policy/#bills) or [Generate draft](https://graytomas11-crypto.github.io/PsychNet/civic/). A successful completion is marked **Llama 3.2 · AI Horde**. No API key or generative model download is required.

- **Provider.** PsychNet uses the [anonymous chat endpoint](https://haidra-org.github.io/AI-Horde/decisions/0035-keep-anonymous-access-on-the-chat-front/) on AI Horde, a volunteer network. Users must be over 13. Review its [terms](https://aihorde.net/terms/) and [privacy policy](https://aihorde.net/privacy/). The service sees the visitor’s IP address. Volunteer workers can read model prompts and public categories may reveal sensitive interests. Turn off **Hosted AI** before submitting for local processing. This preference persists when browser storage is available.
- **Research.** Local retrieval matches the question to reviewed passages. Only public digests, a broad intent and source-specific wording options go to the model. Independent checks require an exact match to the approved language for each passage. Citation URLs are resolved locally. Unsupported questions abstain.
- **Bills.** For reviewed excerpts the model rewrites three approved statements. For pasted text, the browser selects up to three clauses and submits only vocabulary alternatives for editable phrases. It reinserts untouched text and verifies each line locally. Generation requires three eligible clauses of up to 300 characters each and 610 combined. Unsupported or unchanged output falls back to local wording. Check the original bill for omitted provisions. Pasting text cannot establish legislative status.
- **Civic drafts.** Llama writes a request and follow-up question from a broad issue, format, office level and a category such as remote participation. The browser inserts the actual note, recipient, district, committee and signature. Check the draft before use. The app never submits it.
- **Fallback.** Unavailable workers, malformed responses, timeouts after 40 seconds and cancellation leave the local tools usable. The interface identifies the method used. With hosted AI turned off, [TinyBERT](https://huggingface.co/cross-encoder/ms-marco-TinyBERT-L2-v2) can rank local results (up to 20 MB served from the site). For supported local questions the browser requests the model, vocabulary and WebAssembly runtime in parallel. An interrupted file can retry once within the original 22-second limit. The export and the browser both check file lengths and SHA-256 digests before use. A missing or altered file falls back to local evidence search. Previous users can remove the old model cache in the AI controls.
- **ZIP lookup.** The browser resolves a ZIP locally and sends area coordinates to [Census TIGERweb](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Legislative/MapServer). It matches district records to the [Congress Legislators roster](https://github.com/unitedstates/congress-legislators), [Open States](https://github.com/openstates/people) and its indexed mayor records. GitHub receives asset and public roster requests, which may reveal an approximate area or office. [GitHub Pages logs request information](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection). ZIP points cannot identify a household's district reliably. Results can be partial or stale, especially after elections. Missing offices can be entered manually.
- **Coverage and refresh.** State candidates come from the [Open States bulk roster](https://open.pluralpolicy.com/data/legislator-csv/) for all 50 states and DC. The browser checks individual live roles. For temporary errors it retries Census district, place and state roster reads up to twice and individual office reads once. Requests stay at the same URL within a fixed time limit. Empty district results and permanent errors do not trigger retries. It honors server delays and omits credentials and referrers. A network outage can show a dated state snapshot up to 30 days old. Removed records or mismatched roles are excluded. Refresh candidate names, terms and office contacts with `npx tsx scripts/refresh-officials.ts` before release and after office changes. Review changes to `public/officials/`. Local matches require an indexed city, a matching incorporated place and a current mayor role. See `lib/civic/local.ts` for the separate municipal index refresh. Rebuild and publish after refreshing.
- **Hosting.** GitHub Pages serves static files. The live build uses an anonymous, free hosted model with no paid fallback or app credentials. GitHub Pages [usage limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) and public data service availability apply.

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

## Reviewed library and tools

| Area | Included |
| --- | --- |
| Compound profiles | Psilocybin, MDMA, LSD, ketamine, ibogaine, DMT, mescaline, ayahuasca, 5-MeO-DMT and esketamine. Each profile covers pharmacology, trial evidence, targets and risks. |
| Research | 28 primary papers, 14 reviews and 4 FDA documents. The 66 searchable passages and abstract digests are original summaries. The linked records contain the published material. |
| Policy | Dated psilocybin profiles for CA, CO, ID, MI, NM, NY and OR. Other jurisdictions use the federal baseline for the editorial summary. Daily source checks appear separately. |
| Legislation | Four reviewed excerpts with three-point summaries and status as of December 25, 2026. Edited text loses its preassigned status. |
| Civic tools | Five topics, two formats, editable drafts, copy and mailto. A ZIP is an approximate area. Confirm the district and official before use. |
| Offline use | Download a one-page US Letter PDF from each compound or policy page. The downloaded document works offline. Source links require a connection. The integrated API version requires a Next.js server. |

The legal profiles are an editorial snapshot. A municipality’s enforcement priorities can differ from state law. An enacted program may still be in implementation. New Mexico’s [signed act, section 7(C)](https://www.nmlegis.gov/Sessions/25%20Regular/final/SB0219.pdf#page=6) and the [legislative briefing](https://www.nmlegis.gov/handouts/LHHS%20101926%20Item%205%20Psychedelic%20Therapy.pdf#page=5) illustrate why the app distinguishes a rollout goal from confirmed availability. Check the linked records for changes.

## Code map

- `app/` holds the Next.js App Router pages and API route handlers. Secret-bearing API calls run on the server. The live static build calls the volunteer AI service from the browser.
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

## How evidence and safeguards work on the optional server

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

- **Daily feeds** — To reproduce the checks after `npm ci`, install `curl`, `unzip` and Poppler’s `pdftotext`. Run `npx tsx scripts/updates/research.ts`, then repeat with `bills.ts`, `federal.ts` and `laws.ts`. These scripts update `public/updates/` locally. Run `npx tsx scripts/updates/check.ts` to validate the bundle. Inspect partial checks and publication notices before revising reviewed claims.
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

To include the hosted test in a fresh Chrome session, add `LIVE_GENERATION=1`. The test submits five requests to the public volunteer service. It checks completion metadata, cited answers on MDMA and ayahuasca, reviewed and pasted summaries, a real representative lookup and an unsent personalized draft. It rejects generative model downloads and checks for private fields in outgoing traffic.

```sh
PLAYWRIGHT_CHANNEL=chrome LIVE_GENERATION=1 LIVE_PAGES=1 PAGES_URL=https://graytomas11-crypto.github.io/PsychNet/ npm run test:e2e
```

To verify the shared feed on both live sites, use these checks. They compare the displayed state documents and potentially active bill links to the downloaded records for each of the 500 state and compound pairs, exercise all ten research filters, then simulate an outage and recovery. Set `EXPECT_UPDATE` to the exact latest feed timestamp to test for a specific publication after GitHub’s cache has refreshed.

```sh
for origin in https://graytomas11-crypto.github.io https://psychnet.graysontomas.chatgpt.site
do
  PLAYWRIGHT_CHANNEL=chrome LIVE_UPDATES=1 LIVE_PAGES=1 PAGES_URL="$origin/PsychNet/" npm run test:e2e -- updates.spec.ts
done
```

### Read-only checks on both public hosts

The full browser suite runs 19 tests on each live site, including all five update tests. Use both modes to exercise bundled snapshots during simulated network failure and to compare live results across all 500 state and compound pairs. Keep the optional hosted-generation test separate because it intentionally submits requests to the model.

```sh
set -e
for origin in https://graytomas11-crypto.github.io https://psychnet.graysontomas.chatgpt.site
do
  for updates in 0 1
  do
    PLAYWRIGHT_CHANNEL=chrome LIVE_PAGES=1 LIVE_UPDATES="$updates" REQUIRE_MATCHES=1 PAGES_URL="$origin/PsychNet/" npm run test:e2e -- --workers=1
  done
done
```

The shared test fixture permits only same-origin reads, the daily feed and approved public directories. It checks for private query text, prevents service workers from bypassing request interception and blocks all writes. The browser tests disable hosted generation in their isolated contexts to exercise local inference. Bill and outreach checks require completed downloads of the model, vocabulary and WebAssembly runtime within the app’s 22-second inference window before inspecting the output. Office changes or provider outages can require reviewing the expected results.

The ChatGPT host injects a [browser protection script](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/javascript-detections/). Its request must also be blocked. For that host alone, the test verifies the script response, the initiating stack in the same child document, the request shape, and both Playwright and Chromium network failures before counting a confirmed block. A path match alone cannot satisfy the check. A changed script or unexplained write fails the suite. Review the evidence before changing any rule. The report includes counts without challenge values or payloads. The fixture has no effect on site visitors.

The public project uses [GitHub Pages branch publishing](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site). Publish only the contents of `out/`, including `.nojekyll`, at the root of the separate `gh-pages` branch. Keep source code on `main`. Changing `main` alone does not publish a new website. Review the output and verify the live URL after each release. To roll back, revert the relevant deployment commit on `gh-pages`.

### Deploy the optional server edition

For a [Next.js Node deployment](https://nextjs.org/docs/app/getting-started/deploying), prepare these checks on a staging host. Supply the server environment through the host's secret manager. Run `npm start -- --hostname 127.0.0.1 --port 3000` behind an HTTPS reverse proxy on that host. A managed Next.js provider can run the same build and supply the Node runtime. Use this option for live server integrations and HTTP API access.

Before opening access, set rate limits and body-size limits upstream, cap provider spend, review privacy notices and service terms, check individual laws and source updates, and test the configured providers in staging. Verify keyboard navigation and assistive technology on target devices. Confirm the notice, refusal paths, unreviewed-state message, sample recipients, citations and PDF links on the deployed origin. Keep a prior build for rollback.

## Licensing and credits

Original project code is under the [MIT license](LICENSE). See the [bundled third-party notices](public/third-party-notices.txt). Third-party publications, regulatory documents and legislative materials retain their own rights. See [NCBI policies](https://www.ncbi.nlm.nih.gov/home/about/policies/). No copied full-text papers are distributed.

- PsychNet filters, tags and classifies bill records adapted from [Govbot (Chi Hack Night)](https://getgovbot.org/). Its [downloadable data](https://github.com/chihacknight/govbot/blob/main/LICENSE-DATA) is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- [GeoNames postal data](https://www.geonames.org/) was filtered and rearranged under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- U.S. boundaries use a simplified Albers projection derived from [U.S. Atlas](https://github.com/topojson/us-atlas) and U.S. Census data. The [license notice](data/us-atlas-LICENSE.txt) is included.
- The ayahuasca illustration identifies a mixture with variable composition. Individual molecular diagrams were rendered with RDKit from [PubChem](https://pubchem.ncbi.nlm.nih.gov/docs/pug-rest) structure records linked in `data/structures.json`. The decorative [botanical illustration](public/field-study-silver.png) was generated with the built-in imagegen tool using [this prompt](ARTWORK.md). It is unsuitable for species identification.
- Fontsource distributes both fonts under the SIL Open Font License. Lucide and other packages retain their respective licenses.

- The [TinyBERT checkpoint and vocabulary](https://huggingface.co/cross-encoder/ms-marco-TinyBERT-L2-v2/tree/81d1926f67cb8eee2c2be17ca9f793c7c3bd20cc) use the [Apache 2.0 license](data/ai/LICENSE). The build verifies both assets. The ONNX file is the original quantized `model_qint8_arm64.onnx` renamed to `tinybert.onnx`. ONNX Runtime Web uses the [MIT license](data/ai/onnxruntime-LICENSE).
- The public state and city indexes are derived from [Open States People](https://github.com/openstates/people) under CC0.
