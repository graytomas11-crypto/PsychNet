import { phrasing } from './evidence'
import type { Generate } from './generator'
import type { Claim } from '../types'
import { unsafe } from '../safety'
import { compounds, studies } from '../content'

// General queries initially match the editorial overview. Expand that
// overview into one cited digest per study before generating any prose.
export function groundedClaims(claims: Claim[]): Claim[] {
  return claims.flatMap((claim) => {
    const overview = compounds.find(
      (c) => c.summary === claim.text && c.summarySources.join() === claim.sources.join(),
    )
    if (!overview) return [claim]
    return overview.summarySources.flatMap((id) => {
      const passage = studies.find((s) => s.id === id)?.chunks[0]
      return passage ? [{ text: passage.text, sources: [id] }] : []
    })
  })
}

function isSupported(line: string, parts: string[][]): boolean {
  let possibilities = ['']
  for (const choices of parts)
    possibilities = possibilities
      .flatMap((a) => choices.map((b) => (a ? a + ' ' + b : b)))
      .filter((s) => line.startsWith(s))
  return possibilities.includes(line)
}
export async function synthesize(
  question: string,
  claims: Claim[],
  generate: Generate,
): Promise<Claim[] | null> {
  if (unsafe(question) || !claims.length || claims.length > 3) return null
  const rows: string[][][] = []
  for (const claim of claims) {
    const row = claim.sources.length === 1 && phrasing(claim.sources[0], claim.text)
    if (!row) return null
    rows.push(row)
  }
  // The question stays local. The model receives only reviewed evidence and
  // a broad intent derived from the question, never an untrusted substring.
  const intent = /risks?|harms?|adverse|safety|interaction/i.test(question)
    ? 'safety findings'
    : /mechanism|work|receptor/i.test(question)
      ? 'pharmacology'
      : 'research findings and limitations'
  const output = await generate(
    'Write concise plain English findings for the supplied sources in order. Compose each line in parts using the matching vocabulary. Keep population, time, comparison and limitations together. No citation numbers.',
    JSON.stringify({ intent, evidence: claims.map((c) => c.text) }),
    { kind: 'research', rows },
    480,
  )
  const generated = output?.split('\n')
  if (
    !generated ||
    generated.length !== claims.length ||
    generated.some((line, i) => !isSupported(line, rows[i]))
  )
    return null
  return claims.map((claim, i) => ({ ...claim, text: generated[i] }))
}
