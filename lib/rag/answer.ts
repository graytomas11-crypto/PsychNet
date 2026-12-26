import { enabled, generate, modelName } from '../ai/generator'
import { groundedClaims, synthesize } from '../ai/research'
import { rank } from '../ai/rank'
import { studies } from '../content'
import type { Answer, Claim } from '../types'
import { complete } from '../llm'
import { unsafe, refusal } from '../safety'
import { retrieve } from './retrieve'
const abstain =
  'The library doesn’t have enough evidence to answer that question. Try a specific compound and condition, risk or interaction.'
const empty = (message: string): Answer => ({ message, claims: [], sources: [] })
const instruction = `Answer the question strictly from the numbered evidence passages. Return an extractive answer by selecting up to three passage indices, most relevant first. Preserve safety context and contradictory results. If the passages don't address the question, use an empty list. Never add words, citations or outside information. Output only JSON {"indices":[0,1]} with zero-based indices.`
function result(claims: Claim[], mode: string): Answer {
  const sources = [...new Set(claims.flatMap((c) => c.sources))].map((key) => {
    const { id, title, url } = studies.find((s) => s.id === key)!
    return { id, title, url }
  })
  return { claims, sources, mode }
}
export async function answer(question: string): Promise<Answer> {
  if (unsafe(question)) return empty(refusal)
  const retrieved = retrieve(question)
  const candidates = enabled() ? groundedClaims(retrieved) : retrieved
  if (!candidates.length) return empty(abstain)
  const order = await rank(
    question,
    candidates.map((c) => c.text),
  )
  if (enabled()) {
    const selected = order ? order.slice(0, 3).map((i) => candidates[i]) : candidates.slice(0, 3)
    const written = await synthesize(question, selected, generate)
    if (written) return result(written, modelName)
  }
  if (order)
    return result(
      order.slice(0, 3).map((i) => candidates[i]),
      'On-device AI · TinyBERT',
    )
  const output = await complete(
    instruction,
    JSON.stringify({ question, passages: candidates.map((c, index) => ({ index, text: c.text })) }),
  )
  if (output) {
    try {
      const ids: unknown = JSON.parse(output).indices
      if (
        Array.isArray(ids) &&
        ids.length <= 3 &&
        ids.every((i) => Number.isInteger(i) && i >= 0 && i < candidates.length)
      ) {
        if (!ids.length) return empty(abstain)
        return result(
          [...new Set(ids)].map((i) => candidates[i]),
          'Model-selected passages',
        )
      }
    } catch {
      /* Ungrounded or malformed answers never reach the browser. */
    }
  }
  return result(candidates.slice(0, 3), 'Local evidence search')
}
