import type { JSONReport } from '@playwright/test/reporter'
import { feeds, outdated, type Check, type Snapshot } from '../../lib/updates'

export const sites = {
  pages: 'https://graytomas11-crypto.github.io/PsychNet/',
  chat: 'https://psychnet.graysontomas.chatgpt.site/PsychNet/',
}
export type Site = keyof typeof sites
export type Mode = 'snapshot' | 'live'

// Keep the names independent of discovery so a missing, renamed or substituted
// test cannot turn a green run of fewer (or different) checks into a release.
export const cases = [
  { file: 'browser.spec.ts', title: 'ask a question, open its evidence, abstain, refuse, search again' },
  { file: 'browser.spec.ts', title: 'compound class, layout, bookmarks across reload, dossier and PDF' },
  {
    file: 'browser.spec.ts',
    title: 'expanded profiles have distinct evidence and printable references',
  },
  {
    file: 'browser.spec.ts',
    title: 'map by pointer and keyboard, fallback state, ZIP and policy export',
  },
  { file: 'browser.spec.ts', title: 'reviewed bill and new pasted clauses stay separate' },
  {
    file: 'browser.spec.ts',
    title: 'draft an email and phone script with local personal details and no delivery',
  },
  { file: 'browser.spec.ts', title: 'sources filter by topic, ID and document type' },
  { file: 'browser.spec.ts', title: 'no browser errors or overflow at 320' },
  { file: 'browser.spec.ts', title: 'no browser errors or overflow at 390' },
  { file: 'browser.spec.ts', title: 'no browser errors or overflow at 768' },
  { file: 'browser.spec.ts', title: 'no browser errors or overflow at 1280' },
  { file: 'browser.spec.ts', title: 'automated WCAG A and AA checks for main templates' },
  {
    file: 'browser.spec.ts',
    title:
      'loads genuine model weights after the first supported question and refuses unsafe requests before inference',
  },
  { file: 'browser.spec.ts', title: 'reports a missing model and unavailable directories honestly' },
  {
    file: 'updates.spec.ts',
    title: 'research, daily law checks and bill actions are filterable and sourced',
  },
  { file: 'updates.spec.ts', title: 'a failed daily download leaves dated site snapshots usable' },
  {
    file: 'updates.spec.ts',
    title: 'Alaska and Illinois show their official sections and dated comparison copies',
  },
  {
    file: 'updates.spec.ts',
    title: 'Primary law sources, edition notes and agency guide matches stay separate',
  },
  {
    file: 'updates.spec.ts',
    title: 'Georgia conditions and New Mexico session checks show their evidence on mobile',
  },
]

export function verifySuite(report: JSONReport, site: Site, mode: Mode, at: string) {
  const specs = report.suites.flatMap((s) => s.specs)
  const { stats, config } = report
  const expected = [new URL(sites[site]).origin, mode, at].join(' ')
  let blocks = 0
  const rows = cases.map(({ file, title }) => {
    const match = specs.filter((s) => s.file === file && s.title === title)
    const entry = match[0]?.tests[0]
    const attempt = entry?.results[0]
    function fail(reason: string) {
      return { title, status: reason }
    }
    if (match.length !== 1 || match[0].tests.length !== 1) return fail('Missing or duplicate')
    if (
      !entry ||
      entry.expectedStatus !== 'passed' ||
      entry.results.length !== 1 ||
      !attempt ||
      attempt.retry !== 0
    )
      return fail('Skipped or repeated')
    if (
      !match[0].ok ||
      entry.status !== 'expected' ||
      attempt.status !== 'passed' ||
      attempt.error ||
      attempt.errors.length
    ) {
      // Include source coordinates only. Error text can contain URLs, tokens
      // or page content and must never go into a public log or issue.
      const loc = attempt.errorLocation ?? attempt.errors[0]?.location
      const line = loc?.file?.endsWith('/' + file) ? loc.line : match[0].line
      const text = attempt.errors[0]?.message ?? ''
      const category = [
        [/net::ERR_/, 'Network error'],
        [/exact published file|EXPECT_UPDATE/, 'Feed mismatch'],
        [/Model files still missing/, 'Incomplete model download'],
        [/host security request|Unexpected page errors or network requests/, 'Browser guard'],
        [/timeout|timed out/i, 'Timeout'],
      ] as const
      const reason = category.find(([rule]) => rule.test(text))?.[1] ?? 'Failed'
      return fail(reason + ' at ' + file + ' line ' + Number(line))
    }
    if (site === 'chat') {
      const guard = entry.annotations.filter((a) => a.type === 'host protection')
      const count = /^(\d+) verified and blocked$/.exec(guard[0]?.description ?? '')
      if (guard.length !== 1 || !count) return fail('Missing protection evidence')
      blocks += Number(count[1])
    }
    if (title === cases[14].title) {
      const publications = entry.annotations.filter((a) => a.type === 'publication')
      if (publications.length !== 1 || publications[0].description !== expected)
        return fail('Publication not confirmed')
    }
    return { title, status: 'Pass' }
  })
  const passed = rows.filter((r) => r.status === 'Pass').length
  const ok =
    cases.length === 19 &&
    specs.length === 19 &&
    passed === 19 &&
    report.suites.every((s) => !s.suites?.length) &&
    report.errors.length === 0 &&
    stats.expected === 19 &&
    stats.unexpected === 0 &&
    stats.skipped === 0 &&
    stats.flaky === 0 &&
    config.workers === 1 &&
    config.forbidOnly &&
    config.maxFailures === 0 &&
    config.projects.length === 1 &&
    config.projects[0].retries === 0 &&
    config.projects[0].repeatEach === 1
  return { rows, passed, blocks, ok }
}

// The updater deliberately preserves last good records. Report unresolved
// source problems separately even if the sites rendered them correctly.
export function sourceProblems(
  data: Snapshot,
  previous?: Snapshot,
  federalOnly = false,
  now = Date.now(),
) {
  const problems = new Set<string>()
  const failed = (item: Check) => item.status !== 'ok' || outdated(item.checkedAt, now)
  for (const feed of feeds) {
    if (
      previous &&
      (!federalOnly || feed === 'federal') &&
      Date.parse(data[feed].checkedAt!) <= Date.parse(previous[feed].checkedAt!)
    )
      problems.add(feed)
  }
  if (failed(data.federal)) problems.add('federal')
  if (failed(data.research.audit) || Object.values(data.research.compounds).some(failed))
    problems.add('research')
  if (Object.values(data.bills.states).some(failed)) problems.add('bills')
  for (const state of Object.values(data.laws.states)) {
    for (const doc of state.sources) {
      // A dated guide is intentionally partial because it is not a statute.
      if (
        failed(doc) ||
        doc.retryable ||
        (doc.guide &&
          (outdated(doc.guide.checkedAt, now) || !['ok', 'partial'].includes(doc.guide.status)))
      )
        problems.add('laws')
    }
  }
  return [...problems].sort()
}
