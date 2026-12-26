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
  // Decode complete sentences token by token. Only reviewed predicates can
  // follow their matching subjects. A model cannot introduce a new source,
  // change study populations or silently drop a required caveat.
  const lines = rows.map((row) =>
    row.map((segment) => '(' + segment.map((v) => JSON.stringify(v)).join(' | ') + ')').join(' " " '),
  )
  const grammar = 'root ::= ' + lines.join(' "\\n" ') + ' | "REFUSE"'
  const output = await generate(
    'Answer the question using only the supplied evidence. Write a concise plain English finding for each source in order, one line per source. Keep population, time, comparison and limitations together. Do not add citation numbers.',
    JSON.stringify({ question, evidence: claims.map((c) => c.text) }),
    grammar,
    320,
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
