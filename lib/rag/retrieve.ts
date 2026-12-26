import { studies, compounds } from '../content'
import type { Claim } from '../types'

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/post[ -]?traumatic stress disorder/g, 'ptsd')
    .replace(/magic mushrooms?|shrooms?/g, 'psilocybin')
    // Keep 5-MeO-DMT distinct from N,N-DMT when punctuation is stripped.
    .replace(/[‐‑–]/g, '-')
    .replace(
      /\b(?:5[\s-]*(?:meo|methoxy)[\s-]*(?:n\s*,\s*n[\s-]*)?(?:dimethyltryptamine|dmt)|mebufotenin)\b/g,
      '5meodmt',
    )
    .replace(/\b(?:n\s*,\s*n[\s-]*)?(?:dimethyltryptamine|dmt)\b/g, 'dmt')
    .replace(/\bspravato\b/g, 'esketamine')
    .replace(/lysergic acid diethylamide/g, 'lsd')
    .replace(/\b(ecstasy|molly)\b/g, 'mdma')
    .replace(/\bdepressive\b/g, 'depression')
    .replace(/\b(interacts?|interacting|mixing|combining|combination)\b/g, 'interaction')
    .replace(/\b(safe|dangerous|risks?|harms?|dangers?)\b/g, 'safety')
    .replace(/\b(effectively|effective|benefits?)\b/g, 'efficacy')
    .replace(/\b(works?|acts?)\b/g, 'mechanism')
    .replace(/\bapproved\b/g, 'approval')
    .replace(/\b(therapeutic (uses|targets)|uses)\b/g, 'overview')
    .replace(/\b(dangers?|hazards?|adverse reactions?|harmful)\b/g, 'safety')
    .replace(/\b(cardiotoxicity|heart problems|heart rhythm)\b/g, 'cardiac')
    .replace(/\b(traumatic stress)\b/g, 'trauma')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const words = (s: string) =>
  normalize(s)
    .split(/ +/)
    .map((w) => (w === '5meodmt' ? '5-meo-dmt' : w.length > 4 ? w.replace(/s$/, '') : w))
const ignore = new Set(
  words(`the what are have has had did does do why when how which is can could might may will would
or and but between although like of from it its us you we they them i me in on a s an to with for by at
tell show suggest say report read find used use taking take different differences vs versus compare
about please any regarding there that this across some latest recent current so far know known data
evidence scientific clinical research trials studies clinical study studied suggest suggested suggests results findings researchers found
support published papers drug compounds psychedelic medicine substances people humans patients adults
treat treatable treating treatment help helps helpful affect linked related assisted as well being
potential possible commonly common main major associated under during after before if effects mental
health therapies conditions give overview explain describe summarize information more provide new exists exist looked looking examined shown promise status impact based says indicate identified significant important impact seen observed`),
)
const indexed = studies.flatMap((s) =>
  s.chunks.map((c) => ({
    text: c.text,
    id: s.id,
    compounds: s.compounds,
    keys: new Set(words(c.tags.join(' '))),
    tags: c.tags.map(normalize),
  })),
)
const glossary = new Set(indexed.flatMap((c) => [...c.keys]))
export function retrieve(question: string): Claim[] {
  const tokens = words(question)
  const normalized = normalize(question)
  const names = compounds.filter((c) => tokens.includes(c.slug))
  const topic = [
    ...new Set(tokens.filter((w) => w && !ignore.has(w) && !names.some((c) => c.slug === w))),
  ]
  if (topic.some((w) => !glossary.has(w))) return []
  if (!topic.length && names.length > 1) {
    // A joint record is more informative than two separate summaries.
    const shared = indexed.find(
      (row) =>
        row.keys.has('comparison') &&
        names.every((n) => row.compounds.includes(n.slug) || row.tags.includes(n.slug)),
    )
    if (shared) return [{ text: shared.text, sources: [shared.id] }]
  }
  if (!topic.length && names.length && !/trials?|stud(y|ies)|evidence|research/i.test(question)) {
    return names.map((c) => ({ text: c.summary, sources: c.summarySources }))
  }
  if (
    !names.length &&
    !topic.some((w) => !['safety', 'efficacy', 'therapy', 'mechanism', 'approval'].includes(w))
  )
    return []
  const scored = indexed
    .filter((c) => !names.length || names.some((n) => c.compounds.includes(n.slug)))
    .map((c) => {
      const hits = topic.filter((w) => c.keys.has(w))
      const phrases = c.tags.filter(
        (t) => t.includes(' ') && (' ' + normalized + ' ').includes(' ' + t + ' '),
      ).length
      return {
        ...c,
        score: topic.length ? hits.length * 4 + phrases : 1 + Number(c.keys.has('trial')),
        hits,
      }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
  // Don't combine unrelated evidence to imply support for a more specific condition.
  const specific = topic.filter(
    (t) =>
      !['safety', 'efficacy', 'clinical', 'therapy', 'medication', 'mechanism', 'limitation'].includes(
        t,
      ),
  )
  const matches = scored.filter((row) => specific.every((t) => row.keys.has(t)))
  if (topic.some((t) => !matches.some((m) => m.keys.has(t)))) return []
  if (names.some((n) => !matches.some((m) => m.compounds.includes(n.slug)))) return []
  const ordered = [
    ...names.map((n) => matches.find((row) => row.compounds.includes(n.slug))!),
    ...matches,
  ]
  const unique = new Map<string, Claim>()
  for (const row of ordered) {
    if (!unique.has(row.id)) unique.set(row.id, { text: row.text, sources: [row.id] })
  }
  return [...unique.values()].slice(0, 6)
}
