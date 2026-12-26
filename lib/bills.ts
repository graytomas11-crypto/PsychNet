import { enabled, generate, modelName } from './ai/generator'
import { generateSummary } from './ai/legislation'
import { rank } from './ai/rank'
import { complete } from './llm'
import { unsafe, refusal } from './safety'
import bills from '@/data/bills.json'
import { z } from 'zod'

export type Reading = { bullets: string[]; mode: string; status: string; url?: string; note?: string }
const instruction = `Summarize the submitted bill excerpt in exactly 3 short neutral plain-English bullets. Use only the text. Describe proposals conditionally, retain exceptions, actors, dates and negation. Give no advice or predictions. For each bullet include a verbatim supporting quote from the excerpt. Never infer committee status. Return only a JSON array of three objects {"bullet":"...","quote":"..."}. If the excerpt lacks support return [].`
const summary = z
  .array(z.object({ bullet: z.string().min(10).max(350), quote: z.string().min(12) }))
  .length(3)
async function lookup(id: string) {
  if (typeof window !== 'undefined' || process.env.NEXT_PUBLIC_PAGES_BASE) return null
  const key = process.env.LEGISCAN_API_KEY
  if (!key) return null
  try {
    const url = new URL('https://api.legiscan.com/')
    url.search = new URLSearchParams({ key, op: 'getBill', id }).toString()
    const res = await fetch(url, {
      next: { revalidate: 10800 },
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    })
    if (!res.ok) return null
    const { status, bill } = await res.json()
    if (status !== 'OK' || String(bill?.bill_id) !== id || !/^https:\/\/legiscan\.com\//.test(bill.url))
      return null
    const last = bill.history?.at(-1)
    const committee = Number(bill.pending_committee_id) > 0 ? bill.committee?.name : null
    return {
      url: String(bill.url),
      status: [
        bill.state + ' ' + bill.bill_number,
        committee ? 'Committee: ' + committee : 'No pending committee listed',
        last?.action,
        last?.date,
      ]
        .filter(Boolean)
        .join(' · '),
    }
  } catch {
    return null
  }
}
function simplify(text: string) {
  return text
    .replace(/\bshall not\b/gi, 'must not')
    .replace(/\bshall\b/gi, 'must')
    .replace(/\bpursuant to\b/gi, 'under')
    .replace(/\bprior to\b/gi, 'before')
    .replace(/\bin the event that\b/gi, 'if')
    .replace(/\bcommencing on\b/gi, 'starting on')
    .replace(/\bno later than\b/gi, 'by')
    .replace(/\bon an annual basis\b/gi, 'each year')
    .replace(/\bis authorized to\b/gi, 'may')
    .replace(/\bin order to\b/gi, 'to')
    .replace(/\bnotwithstanding\b/gi, 'despite')
    .replace(/\bsubsequent to\b/gi, 'after')
    .replace(/\bhereby\s+/gi, '')
    .replace(/^./, (s) => s.toUpperCase())
}
export async function readBill(text: string, id?: string): Promise<Reading | { error: string }> {
  const known = bills.find((b) => b.text === text)
  if (known) {
    const written = enabled() ? await generateSummary(known.summary, true, generate) : null
    return {
      bullets: written ?? known.summary,
      mode: written ? modelName + ' · Reviewed source' : 'Reviewed excerpt',
      url: known.url,
      status: known.status + ' · Checked ' + known.asOf,
    }
  }
  if (unsafe(text)) return { error: refusal }
  const [meta, generated] = await Promise.all([
    id ? lookup(id) : null,
    complete(instruction, JSON.stringify({ text })),
  ])
  const status =
    meta?.status ||
    (id
      ? 'LegiScan record unavailable. Committee status unverified.'
      : 'Committee status unknown for pasted text.')
  const note = meta ? 'Check that the linked LegiScan record matches your pasted text.' : ''
  if (generated) {
    try {
      const parts = summary.parse(JSON.parse(generated))
      if (
        parts.every(
          (p) => text.includes(p.quote) && !unsafe(p.bullet) && !/(www\.|https?:)/i.test(p.bullet),
        )
      ) {
        return {
          bullets: parts.map((p) => p.bullet),
          mode: 'AI summary · check against input',
          status,
          url: meta?.url,
          note,
        }
      }
    } catch {
      /* fall back to a deterministic plain-language pass */
    }
  }
  const clauses = text
    .split(/(?<=[.!?;])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 12)
  const ranked = clauses.map((s, i) => ({
    s,
    i,
    score: Number(
      /\b(shall|must|prohibit\w*|may|effective|require\w*|appropriat\w*|enact\w*)\b/i.test(s),
    ),
  }))
  const shortlist = ranked.sort((a, b) => b.score - a.score).slice(0, 24)
  const order = enabled()
    ? null
    : await rank(
        'What does this bill require, authorize or prohibit, who is responsible and when does it take effect?',
        shortlist.map((item) => item.s),
      )
  const selected = order ? order.map((i) => shortlist[i]) : shortlist
  const clausesToRead = selected
    .slice(0, 3)
    .sort((a, b) => a.i - b.i)
    .map(({ s }) => s)
  if (enabled() && clausesToRead.length === 3) {
    const written = await generateSummary(clausesToRead, false, generate)
    if (written)
      return {
        bullets: written,
        mode: modelName + ' · Check against input',
        status,
        url: meta?.url,
        note,
      }
  }
  const bullets = clausesToRead.map(simplify)
  if (!bullets.length || bullets.some((b) => b.length > 900))
    return {
      error:
        'Use a shorter legislative excerpt with complete sentences or separate the provisions with line breaks.',
    }
  if (bullets.length === 1) bullets.push('No second standalone provision was identified in the excerpt.')
  if (bullets.length === 2)
    bullets.push('The excerpt alone cannot establish whether the proposal is in effect.')
  return {
    bullets,
    mode: order
      ? 'On-device AI · TinyBERT selected the clauses · check against input'
      : 'Local summary · simplified clauses',
    status,
    url: meta?.url,
    note,
  }
}
