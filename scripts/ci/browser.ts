// Runs without a GitHub token. Do not publish raw Playwright reports, traces,
// page dumps or request data from these live browser contexts.
import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { dailyURL, newest, parseUpdates } from '../../lib/updates'
import { sites, sourceLocations, sourceProblems, verifySuite } from './suite'

async function waitForPublication(expected: Buffer) {
  // Use exactly the visitor URL, without a cache buster or an intercepted
  // response. A lagging CDN must not prevent any of the 19 tests running.
  const deadline = Date.now() + 7 * 60_000
  do {
    try {
      const res = await fetch(dailyURL, {
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      })
      if (res.status === 200 && expected.equals(Buffer.from(await res.arrayBuffer()))) return
    } catch {
      /* independently recheck the public edge */
    }
    await pause(15000)
  } while (Date.now() < deadline)
  console.warn(
    '::warning::Public cache has not confirmed the publication yet. The browser must match it.',
  )
}

async function run() {
  const { SITE: site, MODE: mode, PUBLICATION: revision, RUNNER_TEMP: dir, OPERATION: op } = process.env
  if (
    (site !== 'pages' && site !== 'chat') ||
    (mode !== 'snapshot' && mode !== 'live') ||
    !dir ||
    !revision ||
    !/^[a-f0-9]{40}$/.test(revision) ||
    !process.env.GITHUB_STEP_SUMMARY ||
    !process.env.GITHUB_OUTPUT
  )
    throw Error()
  const file = join(dir, 'current.json')
  const bytes = readFileSync(file)
  const data = parseUpdates(JSON.parse(bytes.toString('utf8')))
  const at = newest(data)
  const previous =
    op === 'refresh' && existsSync(join(dir, 'previous.json'))
      ? parseUpdates(JSON.parse(readFileSync(join(dir, 'previous.json'), 'utf8')))
      : undefined
  const now = Date.now()
  const problems = sourceProblems(data, previous, process.env.VERIFY_FEDERAL_BACKUP === 'true', now)
  const locations = sourceLocations(data, now)
  const label = site + '_' + mode
  console.log('Checking', label, 'against', revision, 'dated', at)
  await waitForPublication(bytes)
  const output = join(dir, 'private-playwright-report.json')
  const testDir = join(dir, 'private-browser-output')
  rmSync(output, { force: true })
  try {
    const child = spawnSync(
      'node_modules/.bin/playwright',
      ['test', '--forbid-only', '--workers=1', '--retries=0', '--reporter=json', '--output', testDir],
      {
        stdio: 'ignore',
        env: {
          ...process.env,
          PAGES_URL: sites[site],
          PLAYWRIGHT_CHANNEL: 'chrome',
          LIVE_PAGES: '1',
          LIVE_UPDATES: mode === 'live' ? '1' : '0',
          LIVE_GENERATION: '0',
          REQUIRE_MATCHES: '1',
          EXPECT_UPDATE: at,
          EXPECT_FEED: file,
          PLAYWRIGHT_JSON_OUTPUT_FILE: output,
        },
      },
    )
    const result = verifySuite(JSON.parse(readFileSync(output, 'utf8')), site, mode, at)
    const ok = child.status === 0 && !child.error && result.ok
    const failedCases = result.rows.flatMap((row, i) => (row.status === 'Pass' ? [] : [i]))
    const evidence = {
      ok,
      passed: result.passed,
      blocks: result.blocks,
      revision,
      at,
      problems,
      locations,
      failedCases,
    }
    appendFileSync(process.env.GITHUB_OUTPUT, label + '=' + JSON.stringify(evidence) + '\n')
    const header = '[' + sites[site] + '](' + sites[site] + ') · ' + mode
    const delays = result.homepageRetries
    const navigation =
      'Homepage GET retries on ' +
      new URL(sites[site]).hostname +
      ' · ' +
      delays.length +
      (delays.length ? ' (HTTP ' + delays.join(', ') + ')' : '')
    console.log(navigation)
    const detail = [
      '### ' + header,
      '',
      result.passed + '/19 checks passed · ' + at + ' · ' + result.blocks + ' confirmed host blocks',
      '',
      navigation,
      '',
      '| Check | Outcome |',
      '|---|---|',
      ...result.rows.map((r) => '| ' + r.title + ' | ' + r.status + ' |'),
      '',
    ]
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, detail.join('\n'))
    console.log(label, JSON.stringify(evidence))
    for (const row of result.rows) console.log(row.status + ' — ' + row.title)
    if (!ok) process.exitCode = 1
  } finally {
    rmSync(output, { force: true })
    rmSync(testDir, { recursive: true, force: true })
  }
}
run().catch(() => {
  console.error('::error::The feed or complete browser report could not be verified.')
  process.exitCode = 1
})
