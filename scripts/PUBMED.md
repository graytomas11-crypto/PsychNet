# Reviewing a PubMed paper

Run these commands at the project root after `npm ci`. The example uses [a study of escitalopram and psilocybin](https://pubmed.ncbi.nlm.nih.gov/34743319/).

## 1. Stage the source privately

```sh
npm run ingest -- 34743319
```

Supply 1–20 space-separated PubMed IDs per request. The script calls [NCBI EFetch](https://www.ncbi.nlm.nih.gov/sites/books/NBK25499/) once per batch. Set `NCBI_EMAIL` in your shell to provide an operator contact. An optional `NCBI_API_KEY` can also be supplied in the shell. The CLI does not load Next.js environment files. Follow [NCBI usage guidance](https://www.ncbi.nlm.nih.gov/books/NBK25497/).

- `review/34743319.source.json` holds PubMed metadata, the published abstract and any copyright notice for comparison.
- `review/34743319.reviewed.json` is the editable template. Both files are private and ignored by Git. Existing files are preserved.

Keep the source file unchanged and exclude the entire review directory from releases, web roots and shared archives. Abstracts may be copyrighted. See the [NCBI disclaimer and copyright notice](https://www.ncbi.nlm.nih.gov/home/about/policies/). To refresh a source, move its existing pair of files to a private backup first.

## 2. Check the evidence and write the digest

Open the PubMed record and check retractions, corrections, study design, comparison group, population, endpoints, follow-up, adverse events and conflicts of interest. Verify the metadata before proceeding. PubMed indexing alone does not establish study quality. Skip material with uncertain support.

Edit the template only. Preserve the ID. Set `kind` to `study` or `review`, and `compounds` to an array of exact slugs from `data/compounds.json`. Write an original plain-language `abstract` of 35–650 characters and 1–12 `chunks`. For example, a single chunk could read

```json
{
  "text": "Healthy volunteers reported less anxiety with psilocybin after escitalopram than after placebo. The trial leaves interactions during long-term psychiatric treatment uncertain.",
  "tags": ["psilocybin", "escitalopram", "SSRI", "anxiety", "interactions"]
}
```

Each chunk needs a standalone evidence statement of 20–650 characters and 1–20 topical tags of up to 60 characters each. Include the population and limitations. These statements can appear verbatim in public answers. Exclude instructions, personal recommendations, dosing, links and identifying patient information.

## 3. Approve the reviewed record locally

```sh
npm run ingest -- --approve review/34743319.reviewed.json
npm run typecheck
npm test
npm run build
```

Approval reads the private source, checks the draft and appends a single entry to `data/studies.json` with a canonical PubMed URL. It rejects duplicate IDs, invalid slugs, unexpected fields, unsafe patterns and extended word-for-word overlap. Automated checks cannot verify a paraphrase, ensure neutrality or detect every unsafe passage. A person must verify every claim against the paper.

Inspect the change and ask the app a relevant question to confirm its citation. Test an unsupported question too. Compound profiles remain separately curated. If using the database mirror, refresh it with the project's documented seed procedure after reviewing the change. This CLI does not deploy or publish anything.
