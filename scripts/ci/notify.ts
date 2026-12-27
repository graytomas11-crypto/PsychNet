// This is the only job with issue permissions. Use Node's built-ins only.
// No packages, browser output, remote page text or user inputs run here.
import { cases } from './cases.mjs'
import { fileURLToPath } from 'node:url'
import { appendFileSync, readFileSync } from 'node:fs'

const owner = 'graytomas11-crypto'
const repository = owner + '/PsychNet'
const root = 'https://github.com/' + repository
const marker = '<!-- psychnet-daily-v1 -->'
const subject = 'PsychNet daily checks need attention'
const drillTitle = 'PsychNet notification test'
// Construct every destination from the checked-in public map. The browser
// runners can select a known location but cannot supply any issue text.
const updatePage = 'https://graytomas11-crypto.github.io/PsychNet/updates/'
const regions: { code: string; name: string }[] = JSON.parse(
  readFileSync(new URL('../../data/states.json', import.meta.url), 'utf8'),
)
const locations = new Map<string, string>()
for (const { code, name } of [...regions, { code: 'US', name: 'U.S. Congress' }]) {
  if (code !== 'DC' && code !== 'US')
    locations.set(
      'laws/' + name,
      '[State law · ' + name + '](' + updatePage + '?view=laws&state=' + code + ')',
    )
  locations.set(
    'bills/' + name,
    '[Legislation · ' + name + '](' + updatePage + '?view=bills&state=' + code + ')',
  )
}
const combinations = {
  pages_snapshot: 'GitHub Pages · saved snapshots',
  pages_live: 'GitHub Pages · live data',
  chat_snapshot: 'ChatGPT Site · saved snapshots',
  chat_live: 'ChatGPT Site · live data',
}
type Job = { result: string; outputs: Record<string, string> }
export type Jobs = Record<'refresh' | 'retry' | 'last_attempt' | 'browser', Job>
type Evidence = {
  ok: boolean
  passed: number
  blocks: number
  revision: string
  at: string
  problems: string[]
  locations: string[]
  failedCases: number[]
}

function readEvidence(text?: string): Evidence | null {
  try {
    const r = JSON.parse(text ?? '')
    if (
      typeof r.ok === 'boolean' &&
      Number.isSafeInteger(r.passed) &&
      r.passed >= 0 &&
      r.passed <= 19 &&
      Number.isSafeInteger(r.blocks) &&
      r.blocks >= 0 &&
      typeof r.revision === 'string' &&
      /^[a-f0-9]{40}$/.test(r.revision) &&
      typeof r.at === 'string' &&
      new Date(r.at).toISOString() === r.at &&
      Array.isArray(r.failedCases) &&
      r.failedCases.length === cases.length - r.passed &&
      new Set(r.failedCases).size === r.failedCases.length &&
      r.failedCases.every((i: number) => Number.isSafeInteger(i) && i >= 0 && i < cases.length) &&
      Array.isArray(r.locations) &&
      r.locations.length <= locations.size &&
      new Set(r.locations).size === r.locations.length &&
      r.locations.every((key: unknown) => typeof key === 'string' && locations.has(key)) &&
      Array.isArray(r.problems) &&
      r.problems.every((s: string) => ['bills', 'research', 'laws', 'federal'].includes(s))
    )
      return r
  } catch {
    /* Missing or truncated output must never count as a pass. */
  }
  return null
}
export function summarize(jobs: Jobs, refreshing: boolean) {
  const problems = new Set<string>()
  // Missing outputs (including skipped or interrupted jobs) are evidence of
  // an incomplete run, never a reason for the report job itself to crash.
  for (const key of ['refresh', 'retry', 'last_attempt', 'browser'] as const) {
    jobs[key] ??= { result: 'missing', outputs: {} }
    jobs[key].outputs ??= {}
  }
  if (jobs.refresh.result !== 'success') problems.add('Update or setup failed')
  for (const [before, after] of [
    [jobs.refresh, jobs.retry],
    [jobs.retry, jobs.last_attempt],
  ]) {
    const required = Number(before.outputs.missing) > 0
    if (after.result !== (required ? 'success' : 'skipped')) problems.add('Recovery incomplete')
  }
  const final = [jobs.last_attempt, jobs.retry, jobs.refresh].find((j) => j.result === 'success')
  if (refreshing && final?.outputs.missing !== '0') problems.add('Unresolved source checks')
  const revision =
    jobs.last_attempt.outputs.revision ||
    jobs.retry.outputs.revision ||
    jobs.refresh.outputs.revision ||
    (refreshing ? '' : jobs.refresh.outputs.previous)
  if (
    !revision ||
    (refreshing && (!jobs.refresh.outputs.previous || revision === jobs.refresh.outputs.previous))
  )
    problems.add('New publication unconfirmed')
  if (jobs.browser.result !== 'success') problems.add('Browser job failed or did not finish')
  let at = ''
  const lines = ['| Site and mode | Passed | Host requests blocked | Result |', '|---|---:|---:|---|']
  for (const [key, name] of Object.entries(combinations)) {
    const r = readEvidence(jobs.browser.outputs[key])
    if (r) {
      at ||= r.at
      for (const feed of r.problems) problems.add('Check the ' + feed + ' feed')
      for (const key of r.locations) problems.add(locations.get(key)!)
    }
    const ok = r && r.ok && r.passed === 19 && r.revision === revision && r.at === at
    if (!ok) {
      if (!r?.failedCases.length) problems.add(name)
      // Index only into the trusted list, never include test or page text
      // supplied by a runner in the notification.
      else for (const index of r.failedCases) problems.add(name + ' — ' + cases[index].title)
    }
    const status = !r ? 'Missing report' : ok ? 'Passed' : 'Check run'
    lines.push(
      '| ' + name + ' | ' + (r?.passed ?? '—') + '/19 | ' + (r?.blocks ?? '—') + ' | ' + status + ' |',
    )
  }
  if (at) lines.push('', 'Feed checked at ' + at + '.')
  if (/^[a-f0-9]{40}$/.test(revision))
    lines.push('', '[Published data ' + revision.slice(0, 8) + '](' + root + '/commit/' + revision + ')')
  const failures = [...problems]
  if (failures.length) lines.push('', '### Needs attention', '', ...failures.map((f) => '- ' + f))
  if (failures.length)
    lines.push('', '[Inspect the public source checks](' + updatePage + '#source-checks)')
  return { failed: failures.length > 0, summary: lines.join('\n') }
}

type Issue = {
  number: number
  title: string
  body: string
  pull_request?: object
  user: { login: string }
  assignees: { login: string }[]
  state: string
}
type Request = <T>(path: string, method?: string, data?: object) => Promise<T>
const api: Request = async (path, method = 'GET', data) => {
  const res = await fetch('https://api.github.com/repos/' + repository + '/issues' + path, {
    method,
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + process.env.GH_TOKEN,
      'Content-Type': 'application/json',
    },
    body: data ? JSON.stringify(data) : undefined,
  })
  if (!res.ok) throw Error('Issue API HTTP ' + res.status)
  return res.json()
}

export async function deliver(
  request: Request,
  summary: string,
  run: string,
  kind: 'failure' | 'recovery' | 'test',
) {
  const test = kind === 'test'
  const link = '[View the workflow and individual checks](' + run + ')'
  const title = test ? drillTitle : subject
  const report =
    '@' +
    owner +
    ' ' +
    (test
      ? 'This is a delivery test. A missing browser report was simulated after the real checks passed. No site outage was detected.'
      : 'A PsychNet check needs attention.') +
    '\n\n' +
    link +
    '\n\n' +
    summary
  // Never edit user-created issues, pull requests or unrelated bot threads.
  const open = test ? [] : await request<Issue[]>('?state=open&per_page=100&sort=updated')
  const active = open.find(
    (i) =>
      !i.pull_request &&
      i.user.login === 'github-actions[bot]' &&
      i.title === subject &&
      i.body?.startsWith(marker + '\n') &&
      Number.isSafeInteger(i.number),
  )
  if (!active && kind === 'recovery') return
  if (active) {
    const body =
      kind === 'failure'
        ? report
        : 'The next complete refresh and all 76 browser checks passed.\n\n' + link
    await request('/' + active.number + '/comments', 'POST', { body })
  }
  const issue =
    active ??
    (await request<Issue>('', 'POST', { title, body: marker + '\n' + report, assignees: [owner] }))
  if (!Number.isSafeInteger(issue.number) || issue.user.login !== 'github-actions[bot]')
    throw Error('Unconfirmed issue')
  if (!active && !issue.assignees.some((a) => a.login === owner)) throw Error('Assignment not confirmed')
  if (kind !== 'failure') {
    const closed = await request<Issue>('/' + issue.number, 'PATCH', {
      state: 'closed',
      state_reason: 'completed',
    })
    if (closed.state !== 'closed') throw Error('Closure not confirmed')
  }
  return root + '/issues/' + issue.number
}

async function main() {
  const {
    GITHUB_REPOSITORY,
    GITHUB_REF,
    GITHUB_RUN_ID,
    GITHUB_RUN_ATTEMPT,
    OPERATION,
    JOBS,
    GITHUB_STEP_SUMMARY,
  } = process.env
  if (
    GITHUB_REPOSITORY !== repository ||
    GITHUB_REF !== 'refs/heads/main' ||
    !GITHUB_RUN_ID?.match(/^\d+$/) ||
    !GITHUB_RUN_ATTEMPT?.match(/^\d+$/) ||
    !process.env.GH_TOKEN ||
    !GITHUB_STEP_SUMMARY ||
    !JOBS
  )
    throw Error('Missing run context')
  const run = root + '/actions/runs/' + GITHUB_RUN_ID + '/attempts/' + GITHUB_RUN_ATTEMPT
  const jobs: Jobs = JSON.parse(JOBS)
  const refreshing = OPERATION === 'refresh'
  const result = summarize(jobs, refreshing)
  const heading = result.failed ? 'PsychNet needs attention' : 'PsychNet passed all 76 browser checks'
  appendFileSync(GITHUB_STEP_SUMMARY, '## ' + heading + '\n\n' + result.summary + '\n')
  console.log(heading + '\n' + result.summary)
  let url
  if (result.failed) {
    process.exitCode = 1
    url = await deliver(api, result.summary, run, 'failure')
  } else if (OPERATION === 'test-alert') {
    // Exercise the same coverage decision and delivery path on a copy.
    // Never alter a real result or publish a simulated outage.
    const drill = structuredClone(jobs)
    delete drill.browser.outputs.chat_live
    const simulated = summarize(drill, false)
    if (!simulated.failed) throw Error('Coverage guard did not detect a missing report')
    url = await deliver(api, simulated.summary, run, 'test')
  } else if (refreshing && process.env.VERIFY_FEDERAL_BACKUP !== 'true') {
    url = await deliver(api, result.summary, run, 'recovery')
  }
  if (url) {
    appendFileSync(GITHUB_STEP_SUMMARY, '\n[Notification thread](' + url + ')\n')
    console.log('Confirmed notification thread', url)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main().catch((error) => {
    console.error(
      '::error::Could not confirm the daily report or owner alert.',
      error instanceof Error && /^Issue API HTTP \d+$/.test(error.message) ? error.message : '',
    )
    process.exitCode = 1
  })
