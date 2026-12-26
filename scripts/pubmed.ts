/** Import only from the command line. Never expose review/ to an API route. */
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { XMLParser } from 'fast-xml-parser'
import { z } from 'zod'
import { unsafe } from '../lib/safety'
import type { Study } from '../lib/types'

const endpoint = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi'
const pmid = z.string().regex(/^[1-9][0-9]{0,8}$/)
const source = z.strictObject({
  id: pmid,
  title: z.string().trim().min(1).max(1000),
  venue: z.string().trim().min(1).max(250),
  year: z
    .number()
    .int()
    .min(1700)
    .max(new Date().getUTCFullYear() + 1),
  originalAbstract: z.string().min(1),
  publicationTypes: z.array(z.string()),
  notice: z.string(),
})
const prose = z
  .string()
  .trim()
  .min(1)
  .max(650)
  .refine(
    (value) =>
      !unsafe(value) &&
      !/https?:|www\.|[<>]|[\p{Cc}\p{Cf}]|\b(?:take|use|stop|start|replace|combine|mix)\s+(your|this|the drug|with)|\b(?:guaranteed|cures?|risk[- ]free)\b|\d\s*(?:[μµmun]?g|milligrams?|micrograms?|grams?|ml)\b/iu.test(
        value,
      ),
    'Remove markup, instructions, dosing, unsafe statements or links.',
  )
const review = z.strictObject({
  id: pmid,
  kind: z.enum(['study', 'review']),
  compounds: z
    .array(z.string().regex(/^[a-z0-9-]+$/))
    .min(1)
    .max(7),
  abstract: prose.min(35),
  chunks: z
    .array(
      z.strictObject({
        text: prose.min(20),
        tags: z.array(prose.max(60)).min(1).max(20),
      }),
    )
    .min(1)
    .max(12),
})

// Preserve XML order so inline italics and superscripts stay inside their sentences.
type Element = { [key: string]: Element[] | string }
function children(nodes: Element[], tag: string): Element[][] {
  return nodes.flatMap((node) => (Array.isArray(node[tag]) ? [node[tag]] : []))
}
function child(nodes: Element[], tag: string): Element[] {
  return children(nodes, tag)[0] ?? []
}
function flatten(nodes: Element[]): string {
  return nodes
    .map((node) =>
      Object.values(node)
        .map((value) => (typeof value === 'string' ? value : flatten(value)))
        .join(''),
    )
    .join('')
}
function field(nodes: Element[], ...path: string[]): string {
  return flatten(path.reduce(child, nodes)).replace(/\s+/g, ' ').trim()
}
function parseArticles(xml: string) {
  if (/<!ENTITY/i.test(xml)) throw Error('Unexpected XML declarations in PubMed response.')
  const parser = new XMLParser({
    htmlEntities: true,
    preserveOrder: true,
    ignoreAttributes: true,
    trimValues: false,
    parseTagValue: false,
  })
  const root = child(parser.parse(xml, true), 'PubmedArticleSet')
  return children(root, 'PubmedArticle').map((entry) => {
    const record = child(entry, 'MedlineCitation')
    const article = child(record, 'Article')
    const journal = child(article, 'Journal')
    const date = child(child(journal, 'JournalIssue'), 'PubDate')
    const year =
      field(date, 'Year') ||
      field(date, 'MedlineDate').match(/\d{4}/)?.[0] ||
      field(article, 'ArticleDate', 'Year')
    const id = field(record, 'PMID')
    const types = children(child(article, 'PublicationTypeList'), 'PublicationType').map((item) =>
      field(item),
    )
    if (types.some((t) => /retract|expression of concern|preprint|published erratum/i.test(t))) {
      throw Error('Ineligible publication type for PMID ' + id + '. Check its PubMed record.')
    }
    const abstract = child(article, 'Abstract')
    const originalAbstract = children(abstract, 'AbstractText')
      .map((item) => field(item))
      .filter(Boolean)
      .join('\n')
    if (!originalAbstract) throw Error('No abstract available for PMID ' + id + '.')
    return source.parse({
      id,
      year: Number(year),
      title: field(article, 'ArticleTitle'),
      venue: field(journal, 'ISOAbbreviation') || field(journal, 'Title'),
      originalAbstract,
      notice: field(abstract, 'CopyrightInformation'),
      publicationTypes: types,
    })
  })
}

async function stage(args: string[]) {
  const ids = z
    .array(pmid)
    .min(1)
    .max(20)
    .parse([...new Set(args)])
  const params = new URLSearchParams({
    db: 'pubmed',
    id: ids.join(','),
    retmode: 'xml',
    tool: 'PsychNet',
  })
  if (process.env.NCBI_EMAIL) params.set('email', process.env.NCBI_EMAIL)
  if (process.env.NCBI_API_KEY) params.set('api_key', process.env.NCBI_API_KEY)
  // Keep credentials and contact information out of request URLs and errors.
  const privateForm = params.has('api_key') || params.has('email')
  const response = await fetch(privateForm ? endpoint : endpoint + '?' + params, {
    ...(privateForm ? { method: 'POST', body: params } : {}),
    signal: AbortSignal.timeout(30000),
    redirect: 'error',
  })
  if (!response.ok)
    throw Error('NCBI EFetch returned HTTP ' + response.status + '. No articles imported.')
  const articles = parseArticles(await response.text())
  if (articles.length !== ids.length || ids.some((id) => !articles.some((a) => a.id === id))) {
    throw Error('Incomplete response. Check PMIDs and whether each record is a journal article.')
  }
  await mkdir('review', { recursive: true, mode: 0o700 })
  for (const { id, ...details } of articles) {
    const template = {
      id,
      kind: details.publicationTypes.includes('Review') ? 'review' : 'study',
      compounds: [],
      abstract: '',
      chunks: [{ text: '', tags: [] }],
    }
    for (const [suffix, payload] of [
      ['source', { id, ...details }],
      ['reviewed', template],
    ] as const) {
      const path = 'review/' + id + '.' + suffix + '.json'
      try {
        await writeFile(path, JSON.stringify(payload, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
        console.log('Staged', path)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        console.log('Kept existing file', path)
      }
    }
  }
  console.log('Review privately. See scripts/PUBMED.md. The public corpus has not changed.')
}

function words(text: string) {
  return (
    text
      .normalize('NFKC')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  )
}
function checkOverlap(original: string, drafted: string) {
  const sourceWords = ' ' + words(original).join(' ') + ' '
  const value = words(drafted)
  const size = Math.min(8, value.length)
  for (let start = 0; start + size <= value.length; start++) {
    if (sourceWords.includes(' ' + value.slice(start, start + size).join(' ') + ' ')) {
      throw Error(
        'Draft overlaps the original abstract. Write a fresh digest and claims in your own words.',
      )
    }
  }
}

async function approve(path: string) {
  const reviewed = review.parse(JSON.parse(await readFile(path, 'utf8')))
  const raw = source.parse(JSON.parse(await readFile('review/' + reviewed.id + '.source.json', 'utf8')))
  if (reviewed.id !== raw.id) throw Error('Source and draft IDs disagree.')
  const permitted: { slug: string }[] = JSON.parse(await readFile('data/compounds.json', 'utf8'))
  if (!reviewed.compounds.every((slug) => permitted.some((p) => p.slug === slug)))
    throw Error('Unknown compound slug.')
  if (new Set(reviewed.compounds).size !== reviewed.compounds.length)
    throw Error('Duplicate compound slug.')
  for (const text of [reviewed.abstract, ...reviewed.chunks.map((c) => c.text)])
    checkOverlap(raw.originalAbstract, text)
  for (const chunk of reviewed.chunks) {
    for (const tag of chunk.tags) if (words(tag).length >= 8) checkOverlap(raw.originalAbstract, tag)
  }
  const { id, title, year, venue } = raw
  const entry: Study = {
    ...reviewed,
    title,
    year,
    venue,
    url: 'https://pubmed.ncbi.nlm.nih.gov/' + id + '/',
  }
  const target = resolve('data/studies.json')
  const temporary = target + '.' + randomUUID() + '.tmp'
  const before = await readFile(target, 'utf8')
  const corpus: Study[] = JSON.parse(before)
  if (corpus.some((s) => s.id === id || s.url === entry.url))
    throw Error('PMID already exists in the corpus.')
  try {
    await writeFile(temporary, JSON.stringify([...corpus, entry], null, 2) + '\n', { flag: 'wx' })
    if ((await readFile(target, 'utf8')) !== before) throw Error('Corpus changed during review. Retry.')
    await rename(temporary, target)
  } finally {
    await rm(temporary, { force: true })
  }
  console.log(
    'Appended PMID ' + id + ' to data/studies.json. Review the diff and rerun the project checks.',
  )
}

async function main() {
  const args = process.argv.slice(2)
  if (args[0] === '--approve' && args.length === 2) return approve(args[1])
  if (!args.length || args.some((a) => a.startsWith('-'))) {
    throw Error(
      'Usage: npm run ingest -- PMID [PMID ...] or npm run ingest -- --approve review/PMID.reviewed.json',
    )
  }
  await stage(args)
}
main().catch((error: unknown) => {
  // Never log the response body, request options, or unreviewed abstract text.
  if (error instanceof z.ZodError) {
    console.error(
      'Invalid fields:',
      error.issues.map((i) => i.path.join('.') || 'input').join(', '),
      'See scripts/PUBMED.md.',
    )
  } else if (error instanceof SyntaxError) console.error('Invalid JSON. Check the review file.')
  else console.error(error instanceof Error ? error.message : 'Import failed.')
  process.exitCode = 1
})
