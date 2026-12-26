import bills from '../../data/bills.json'
import { unsafe } from '../safety'

import type { Generate } from './generator'

// Constrain generation at the phrase level. All other spans must survive in
// place, including actors, qualifications, dates, references and exceptions.
type Choices = Record<string, string[]>
const legal: Choices = {
  'shall not': ['must not'],
  shall: ['must'],
  'may not': ['may not'],
  must: ['must'],
  may: ['may'],
  'on an annual basis': ['each year', 'once a year'],
  annually: ['each year', 'yearly'],
  'on a quarterly basis': ['each quarter', 'quarterly'],
  'on a monthly basis': ['each month', 'monthly'],
  'pursuant to': ['under', 'in accordance with'],
  'prior to': ['before'],
  'in the event that': ['if'],
  'commencing on': ['starting on', 'beginning on'],
  'no later than': ['by', 'on or before'],
  'is authorized to': ['may', 'is permitted to'],
  'is required to': ['must', 'has to'],
  'are required to': ['must', 'have to'],
  'are authorized to': ['may', 'are permitted to'],
  'for the purpose of': ['for', 'for the purpose of'],
  'in the absence of': ['without', 'in the absence of'],
  'on a weekly basis': ['each week', 'weekly'],
  'on a daily basis': ['each day', 'daily'],
  'in order to': ['to'],
  'subsequent to': ['after'],
  'takes effect': ['goes into effect', 'takes effect'],
  'establish a program': ['set up a program', 'create a program'],
  'adopt rules': ['adopt rules', 'formally approve rules'],
  'publish a report': ['publish a report', 'make a report public'],
  'submit a report': ['send in a report', 'submit a report'],
  'establish a commission': ['set up a commission', 'create a commission'],
  'hold a hearing': ['hold a hearing', 'conduct a hearing'],
}

// Editorial paraphrases are available only for a complete, exact seed match.
// Preserve the distinct language for proposed and enacted measures.
const editorial: Choices = {
  'would require': ['would mandate', 'would require'],
  'an individual decision': ['a separate decision', 'an individual decision'],
  'make that decision': ['decide on the setting', 'make that choice'],
  'would have to follow': ['would need to follow', 'would have to comply with'],
  'must combine': ['must bring together', 'must combine'],
  'for reporting': ['for their reports', 'to compile their reports'],
  'submit reports': ['send reports', 'submit reports'],
  'every three months': ['every three months', 'each quarter'],
  'bars the sale of': ['prohibits the sale of', 'bans the sale of'],
  'covered by this section': ['this section covers', 'covered by this section'],
  'must oversee': ['must supervise', 'must oversee'],
  'its oversight covers': ['its oversight includes', 'it must oversee'],
  'check compliance with': ['verify compliance with', 'check adherence to'],
  'defines a preparation meeting as': [
    'counts a preparatory meeting as',
    'includes a preparatory meeting as',
  ],
  'the definition includes': ['the definition also covers', 'the definition includes'],
  'a session for administration': ['an administration session', 'a session for administration'],
  'it also includes': ['it also covers', 'it also includes'],
  'called integration': ['known as integration', 'called integration'],
}

const instruction =
  'Rewrite each provision in plain English. Use exactly three lines in the same order, composed of the designated text parts without headings or numbering. Keep all actors, deadlines, negation, exceptions, conditions, and the distinction between proposed, required and permitted actions. Do not infer legal status. Use only the supplied provisions. If unsafe, output REFUSE.'

function sentence(text: string, choices: Choices) {
  const spans: string[][] = []
  // The regex consists entirely of fixed, trusted English phrases.
  const terms = Object.keys(choices)
    .sort((a, b) => b.length - a.length)
    .join('|')
  const pattern = new RegExp('\\b(' + terms + ')\\b', 'gi')
  let cursor = 0
  for (const match of text.matchAll(pattern)) {
    const index = match.index
    if (index > cursor) spans.push([text.slice(cursor, index)])
    const term = match[0].toLowerCase()
    const prefix = text.slice(0, index)
    // Don't change agreement across a compound subject, a negation or a
    // calendar date. Leave capitalized May and quoted legal terms intact.
    const singular =
      /^(?:the (?:department|agency|board|commission|state|director|office|committee)|it) $/i.test(
        prefix,
      )
    const verb = /^ [a-z]/.test(text.slice(index + match[0].length))
    let options = choices[term]
    if ((prefix.match(/["“”]/g)?.length ?? 0) % 2 === 1 || match[0] === 'May') options = [match[0]]
    else if (singular && verb && term === 'may') options = ['may', 'has authority to']
    else if (
      singular &&
      verb &&
      (term === 'must' || term === 'shall') &&
      !/^ not\b/i.test(text.slice(index + match[0].length))
    )
      options = ['must', 'has to']
    spans.push(options.map((value) => (index === 0 ? value[0].toUpperCase() + value.slice(1) : value)))
    cursor = index + match[0].length
  }
  if (cursor < text.length) spans.push([text.slice(cursor)])
  return spans
}

// Verify the resulting language independently of the runtime's grammar
// enforcement. No untrusted text is interpreted as a regular expression.
function matches(text: string, spans: string[][]) {
  let offsets = new Set([0])
  for (const span of spans) {
    const next = new Set<number>()
    for (const offset of offsets)
      for (const phrase of span) if (text.startsWith(phrase, offset)) next.add(offset + phrase.length)
    if (!next.size) return false
    offsets = next
  }
  return offsets.has(text.length)
}

export async function generateSummary(
  clauses: string[],
  reviewed: boolean,
  generate: Generate,
): Promise<string[] | null> {
  if (
    clauses.length !== 3 ||
    clauses.some(
      (line) =>
        typeof line !== 'string' ||
        line.trim().length < 10 ||
        line.length > 300 ||
        /[\p{C}\p{Zl}\p{Zp}]|https?:|www\.|<\||\|>/iu.test(line),
    )
  )
    return null
  if (reviewed && !bills.some((b) => b.summary.every((line, i) => line === clauses[i]))) return null
  const source = clauses.map((line) => {
    // Render the reviewed Oregon prohibition neutrally before model input.
    const safe = reviewed
      ? line.replace('bars selling information', 'bars the sale of information')
      : line
    return safe.trim().replace(/[;.]?$/, '.')
  })
  if (source.join(' ').length > 610 || unsafe(source.join(' '))) return null
  const lines = source.map((text) => sentence(text, reviewed ? editorial : legal))
  // Deterministic editing alone is not a generative model response.
  if (!lines.some((line) => line.some((span) => span.length > 1))) return null
  // Pasted spans stay local. The model only receives fixed vocabulary options
  // for each editable phrase. Reinsert the original conditions unchanged.
  const payload = reviewed
    ? { provisions: source }
    : {
        task: 'Write plain-language replacements for the marked legislative phrases in order.',
        phrases: lines.map((line) =>
          line.flatMap((v, i) => (v.length > 1 ? [{ part: i + 1, variants: v }] : [])),
        ),
      }
  try {
    const answer = await generate(
      instruction,
      JSON.stringify(payload),
      { kind: 'bill', rows: lines },
      320,
    )
    if (!answer || answer.length > 1100 || unsafe(answer)) return null
    const bullets = answer.trim().split(/\r?\n/)
    if (
      bullets.length !== 3 ||
      !bullets.every((text, i) => matches(text, lines[i])) ||
      bullets.every((text, i) => text === source[i])
    )
      return null
    return bullets
  } catch {
    return null
  }
}
