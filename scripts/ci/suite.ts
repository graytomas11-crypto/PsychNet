import type { JSONReport } from '@playwright/test/reporter'
import { feeds, type Snapshot } from '../../lib/updates'
import { cases } from './cases.mjs'
export { cases }
import { sourceIssues, sourceRows } from '../../lib/source-health'

import { sites, transientStatus } from './homepage'
export { sites }
export type Site = keyof typeof sites
export type Mode = 'snapshot' | 'live'

export function verifySuite(report: JSONReport, site: Site, mode: Mode, at: string) {
  const specs = report.suites.flatMap((s) => s.specs)
  const { stats, config } = report
  const expected = [new URL(sites[site]).origin, mode, at].join(' ')
  let blocks = 0
  const homepageRetries: number[] = []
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
    for (const a of entry.annotations.filter((a) => a.type === 'homepage retry')) {
      const value = a.description
      if (typeof value !== 'string' || !/^[45][0-9]{2}$/.test(value) || !transientStatus(Number(value)))
        return fail('Invalid homepage retry evidence')
      homepageRetries.push(Number(value))
    }
    if (
      !match[0].ok ||
      entry.status !== 'expected' ||
      attempt.status !== 'passed' ||
      attempt.error ||
      attempt.errors.length
    ) {
      // Reconstruct the hostname from the fixed site map. Never publish
      // error text, response URLs or arbitrary browser annotations.
      const statuses = entry.annotations.filter((a) => a.type === 'site document status')
      const code = statuses[0]?.description
      const documentError =
        statuses.length === 1 && typeof code === 'string' && /^[45][0-9]{2}$/.test(code)
          ? 'HTTP ' + code + ' on ' + new URL(sites[site]).hostname
          : undefined
      const loc = attempt.errorLocation ?? attempt.errors[0]?.location
      const line = loc?.file?.endsWith('/' + file) ? loc.line : match[0].line
      const text = attempt.errors[0]?.message ?? ''
      const category = [
        [/net::ERR_/, 'Network error'],
        [/exact published file|EXPECT_UPDATE/, 'Feed mismatch'],
        [/Model files still missing/, 'Incomplete model download'],
        [/host security request/, 'Unconfirmed host block'],
        [/Unexpected page errors or network requests/, 'Browser guard'],
        [/timeout|timed out/i, 'Timeout'],
      ] as const
      const reason = documentError ?? category.find(([rule]) => rule.test(text))?.[1] ?? 'Failed'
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
  return { rows, passed, blocks, homepageRetries, ok }
}

// Share the panel's review rules. Transmit only fixed jurisdiction labels,
// never the source titles, exceptions, session names or URLs.
export function sourceLocations(data: Snapshot, now = Date.now()) {
  const labels = new Set<string>()
  for (const row of sourceRows(data, now)) {
    if (row.review && (row.feed === 'laws' || row.feed === 'bills'))
      labels.add(row.feed + '/' + row.area)
  }
  return [...labels].sort()
}

// The updater deliberately preserves last good records. Report unresolved
// source problems separately even if the sites rendered them correctly.
export function sourceProblems(
  data: Snapshot,
  previous?: Snapshot,
  federalOnly = false,
  now = Date.now(),
) {
  const problems = new Set(sourceIssues(data, now))
  for (const feed of feeds) {
    if (
      previous &&
      (!federalOnly || feed === 'federal') &&
      Date.parse(data[feed].checkedAt!) <= Date.parse(previous[feed].checkedAt!)
    )
      problems.add(feed)
  }
  return [...problems].sort()
}
