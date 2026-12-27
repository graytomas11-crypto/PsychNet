import { test } from './read-only'
import { expect } from '@playwright/test'
import { allStates, slugs, dailyURL, parseUpdates, newest } from '../lib/updates'
import { readFileSync } from 'node:fs'
import { feeds } from '../lib/updates'
import states from '../data/states.json'

const live = process.env.LIVE_UPDATES === '1'
const route = process.env.PAGES_URL ? './updates/' : '/updates'
test('research, daily law checks and bill actions are filterable and sourced', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  // The hosted build reads the public feed even during local release checks.
  // Compare the schedule date to the actual response, never a bundled fixture.
  const received =
    live || process.env.LIVE_PAGES === '1'
      ? page.waitForResponse((r) => r.url() === dailyURL && r.status() === 200)
      : null
  expect((await page.goto(route))?.status()).toBe(200)
  const panel = page.locator('.watch')
  const response = received ? await received : null
  const data = parseUpdates(
    response
      ? await response.json()
      : Object.fromEntries(
          feeds.map((name) => [
            name,
            JSON.parse(readFileSync('public/updates/' + name + '.json', 'utf8')),
          ]),
        ),
  )
  if (response) {
    expect(response.request().method()).toBe('GET')
    // Chrome may expose an empty provisional referer. Check the actual sent header.
    expect(await response.request().headerValue('referer')).toBeNull()
    await expect(panel).toHaveAttribute('data-origin', 'daily')
    await expect(panel.locator('time')).toHaveAttribute('datetime', newest(data))
    if (process.env.EXPECT_UPDATE) expect(newest(data)).toBe(process.env.EXPECT_UPDATE)
    if (process.env.EXPECT_FEED) {
      const same = (await response.body()).equals(readFileSync(process.env.EXPECT_FEED))
      expect(same, 'The browser must receive the exact published file').toBe(true)
      expect(new URL(page.url()).origin).toBe(new URL(process.env.PAGES_URL!).origin)
      test.info().annotations.push({
        type: 'publication',
        description: [new URL(page.url()).origin, live ? 'live' : 'snapshot', newest(data)].join(' '),
      })
    }
    console.log('Validated the live download on', new URL(page.url()).origin, newest(data))
  }
  const ledger = panel.locator('.source-health')
  await expect(ledger).toHaveAttribute('data-edition', response ? 'daily' : 'saved')
  await ledger.locator('summary').first().press('Enter')
  await expect(ledger.locator('[data-feed]')).toHaveCount(4)
  await expect(ledger.getByRole('link', { name: 'Browser test history' })).toHaveAttribute(
    'href',
    'https://github.com/graytomas11-crypto/PsychNet/actions/workflows/refresh.yml',
  )
  const [log] = await Promise.all([
    page.waitForEvent('download'),
    ledger.getByRole('button', { name: 'Download source checks (CSV)' }).click(),
  ])
  expect(log.suggestedFilename()).toBe('PsychNet-source-checks-' + newest(data).slice(0, 10) + '.csv')
  const csv = readFileSync(await log.path(), 'utf8')
  const docs = Object.values(data.laws.states).flatMap((state) => state.sources)
  const count =
    docs.length +
    docs.filter((d) => d.guide).length +
    Object.keys(data.bills.states).length +
    slugs.length * 2 +
    1
  expect(csv.trim().split('\r\n')).toHaveLength(count + 1)
  expect(csv).toContain(data.research.compounds.psilocybin.url)
  expect(csv).toContain(response ? 'Daily feed' : 'Saved snapshot')
  await ledger.locator('summary').first().press('Enter')
  const compound = panel.getByRole('combobox', { name: 'Compound' })
  const state = panel.getByRole('combobox', { name: 'Jurisdiction' })
  await expect(panel.locator('.feed-results > li')).toHaveCount(12)
  await panel.getByRole('button', { name: /Show more/ }).click()
  await expect(panel.locator('.feed-results > li')).toHaveCount(24)
  for (const slug of slugs) {
    await compound.selectOption(slug)
    const href = await panel.locator('.feed-results h3 a').first().getAttribute('href')
    expect(href).toMatch(/^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/\d+\/$/)
    if (live) expect(data.research.compounds[slug].items.some((r) => r.url === href)).toBeTruthy()
  }
  await panel.getByRole('button', { name: 'Laws', exact: true }).click()
  await expect(panel.locator('.law-results > li')).toHaveCount(50)
  const block = panel.locator('.fed-block')
  const f = data.federal
  await expect(block).toHaveAttribute('data-source', f.source ?? 'ecfr')
  await expect(block).toHaveAttribute('data-status', f.status)
  await expect(block).toHaveAttribute('data-checked', f.checkedAt!)
  await expect(block).toContainText(f.asOf)
  if (f.source === 'govinfo')
    await expect(block.locator('a[href^="https://www.govinfo.gov/"]')).toHaveCount(1)
  if (f.deaCompared) await expect(block).toContainText(f.deaCompared)
  for (const slug of slugs) {
    await compound.selectOption(slug)
    await expect(panel.locator('.fed-block li a')).toHaveAttribute('href', /^https:\/\/www.ecfr.gov\//)
    const federalEntry = f.compounds[slug]
    if (federalEntry) {
      await expect(block.locator('li a')).toHaveAttribute('href', federalEntry.url)
      await expect(block.locator('li a')).toHaveText(
        federalEntry.term + ' · Schedule ' + federalEntry.schedule,
      )
      if (federalEntry.relation) await expect(block).toContainText(federalEntry.relation)
    }
    const rows = await panel.locator('.law-results > li').evaluateAll((nodes) =>
      nodes.map((n) => ({
        state: n.querySelector('strong')?.textContent,
        urls: Array.from(n.querySelectorAll('h3 a'), (a) => a.getAttribute('href')),
        hits: n.querySelectorAll('.hit-list span').length,
      })),
    )
    for (const code of allStates) {
      const row = rows.find((r) => r.state === states.find((s) => s.code === code)?.name)
      expect(row?.urls.length).toBeGreaterThan(0)
      if (live) {
        const sources = data.laws.states[code].sources
        expect(row?.urls).toEqual(sources.map((s) => s.url))
        expect(row?.hits).toBe(sources.filter((s) => s.matches.includes(slug)).length)
      }
    }
  }
  const documents = panel.getByRole('combobox', { name: 'State documents' })
  await compound.selectOption('esketamine')
  await documents.selectOption('direct')
  await expect(panel.locator('.law-results')).toContainText('Alabama')
  await documents.selectOption('changes')
  await expect(page).toHaveURL(/documents=changes/)
  await documents.selectOption('all')
  await state.selectOption('OR')
  await expect(panel.locator('.law-results > li')).toHaveCount(1)
  await expect(panel.locator('.law-results > li')).toContainText('Oregon')
  await panel.getByRole('button', { name: 'Legislation', exact: true }).click()
  await state.selectOption('')
  await compound.selectOption('')
  const status = panel.getByRole('combobox', { name: 'Bill status' })
  await status.selectOption('active')
  await expect(panel.locator('.feed-results li').first()).toContainText('Potentially active')
  await expect(panel.locator('.feed-results h3 a').first()).toHaveAttribute('href', /^https?:\/\//)
  for (const code of allStates) {
    await state.selectOption(code)
    await expect(state).toHaveValue(code)
    await expect(panel.locator('.feed-content')).toContainText(/bills screened/)
    if (live) {
      const expected = data.bills.states[code].items.filter((b) => b.status === 'active')
      await expect(panel.locator('.feed-results li')).toHaveCount(Math.min(12, expected.length))
      for (const slug of slugs) {
        await compound.selectOption(slug)
        const links = await panel
          .locator('.feed-results h3 a')
          .evaluateAll((nodes) => nodes.map((a) => a.getAttribute('href')))
        const wanted = expected
          .filter((i) => i.compounds.includes(slug))
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, 12)
        expect(links, code + ' / ' + slug).toEqual(wanted.map((i) => i.url))
      }
      await compound.selectOption('')
    }
  }
  await state.selectOption('NY')
  await compound.selectOption('psilocybin')
  await status.selectOption('all')
  await page.reload()
  await expect(state).toHaveValue('NY')
  await expect(compound).toHaveValue('psilocybin')
  await expect(panel.locator('.feed-results li').first()).toContainText('New York')
  await page.setViewportSize({ width: 320, height: 750 })
  for (const tab of ['Laws', 'Legislation', 'Research']) {
    await panel.getByRole('button', { name: tab, exact: true }).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  }
  expect(errors).toEqual([])
})
if (process.env.LIVE_PAGES === '1')
  test('a failed daily download leaves dated site snapshots usable', async ({ page }) => {
    await page.route(dailyURL, (r) => r.abort())
    await page.goto(route + '?view=laws&state=CA&compound=ayahuasca#source-checks')
    await expect(page.locator('.watch')).toHaveAttribute('data-origin', 'bundled')
    await expect(page.locator('.feed-sync')).toContainText('Saved snapshot')
    await expect(page.locator('#source-checks')).toHaveJSProperty('open', true)
    await expect(page.locator('#source-checks')).toHaveAttribute('data-edition', 'saved')
    await expect(page.locator('#source-checks [data-feed]')).toHaveCount(4)
    await expect(page.locator('.law-results>li')).toContainText('California')
    await expect(page.locator('.fed-block')).toContainText('Ayahuasca')
    await page.unroute(dailyURL)
    if (live) {
      // Interrupt only the first GET after the sustained outage. The next
      // response has to come directly from the live feed and pass validation.
      let interrupted = false
      await page.route(
        dailyURL,
        async (r) => {
          interrupted = r.request().method() === 'GET'
          await r.abort('connectionreset')
        },
        { times: 1 },
      )
      const [recovered] = await Promise.all([
        page.waitForResponse((r) => r.url() === dailyURL && r.status() === 200),
        page.getByRole('button', { name: 'Refresh', exact: true }).click(),
      ])
      await expect(page.locator('.watch')).toHaveAttribute('data-origin', 'daily')
      expect(interrupted).toBe(true)
      expect(recovered.request().method()).toBe('GET')
      expect(recovered.request().redirectedFrom()).toBeNull()
      expect(await recovered.request().headerValue('referer')).toBeNull()
      if (process.env.EXPECT_FEED)
        expect((await recovered.body()).equals(readFileSync(process.env.EXPECT_FEED))).toBe(true)
      // Keep the last confirmed records offline, then recover automatically
      // on the browser's own online event, without a manual refresh.
      await page.context().setOffline(true)
      try {
        await page.getByRole('button', { name: 'Refresh', exact: true }).click()
        await expect(page.locator('.watch')).toHaveAttribute('data-origin', 'cached')
        await expect(page.locator('.source-health')).toHaveAttribute('data-edition', 'saved')
        await expect(page.locator('.law-results>li')).toContainText('California')
      } finally {
        await page.context().setOffline(false)
      }
      await expect(page.locator('.watch')).toHaveAttribute('data-origin', 'daily')
      await expect(page.locator('.source-health')).toHaveAttribute('data-edition', 'daily')
    }
  })

test('Alaska and Illinois show their official sections and dated comparison copies', async ({
  page,
}) => {
  const testBackup = process.env.LIVE_PAGES === '1' && !live
  if (testBackup) await page.route(dailyURL, (r) => r.abort())
  await page.goto(route + '?view=laws&state=AK')
  const panel = page.locator('.watch')
  await expect(panel).toHaveAttribute('data-origin', live ? 'daily' : 'bundled')
  const state = panel.getByRole('combobox', { name: 'Jurisdiction' })
  await expect(state).toHaveValue('AK')
  for (const [code, numbers] of [
    ['AK', ['11.71.150', '11.71.170']],
    ['IL', ['204', '208']],
  ] as const) {
    await state.selectOption(code)
    const pairs = panel.locator('.law-source[data-verification]')
    await expect(pairs).toHaveCount(2)
    for (const [index, number] of numbers.entries()) {
      const source = pairs.nth(index)
      await expect(source).toContainText(number)
      const a = source.getByRole('link', { name: /Tocqueville copy/ })
      if ((await source.getAttribute('data-verification')) === 'copy-only') {
        await expect(source.getByRole('link', { name: 'Official text' })).toHaveAttribute(
          'href',
          /^https:\/\/www\.(akleg|ilga)\.gov\//,
        )
      } else {
        await expect(source.locator('h3 a')).toHaveAttribute(
          'href',
          /^https:\/\/www\.(akleg|ilga)\.gov\//,
        )
        expect(await a.getAttribute('href')).toContain('section-' + number)
      }
      if (live && process.env.REQUIRE_MATCHES === '1') {
        await expect(source).toHaveAttribute('data-verification', 'match')
        await expect(source).toContainText('Section text matched')
        await expect(a).toContainText(/\d{4}-\d{2}-\d{2}/)
      }
    }
    await page.setViewportSize({ width: 320, height: 720 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  }
})

test('Primary law sources, edition notes and agency guide matches stay separate', async ({ page }) => {
  if (process.env.LIVE_PAGES === '1' && !live) await page.route(dailyURL, (r) => r.abort())
  const fetched = live ? page.waitForResponse((r) => r.url() === dailyURL && r.status() === 200) : null
  await page.goto(route + '?view=laws')
  const watch = page.locator('.watch')
  await expect(watch).toHaveAttribute('data-origin', live ? 'daily' : 'bundled')
  const laws = parseUpdates(
    fetched
      ? await (await fetched).json()
      : Object.fromEntries(
          feeds.map((name) => [
            name,
            JSON.parse(readFileSync('public/updates/' + name + '.json', 'utf8')),
          ]),
        ),
  ).laws
  const documents = allStates.flatMap((code) => laws.states[code].sources)
  const guides = documents.flatMap((d) => (d.guide ? [d.guide] : []))
  expect(guides.length).toBe(5)
  expect(documents.length).toBeGreaterThanOrEqual(78)
  await expect(watch).toContainText('of ' + documents.length + ' monitored documents')
  const cards = watch.locator('.law-source')
  await expect(cards).toHaveCount(documents.length)
  const rows = await cards.evaluateAll((items) =>
    items.map((item) => ({
      law: item.querySelector('h3 a')?.getAttribute('href'),
      guide: item.querySelector('.guide-source a')?.getAttribute('href'),
      related: item.querySelector('.related-source a')?.getAttribute('href'),
      text: item.textContent,
    })),
  )
  for (const d of documents) {
    const r = rows.find((row) => row.law === d.url)
    expect(r, d.title).toBeDefined()
    expect(r?.guide).toEqual(d.guide?.url)
    expect(r?.related).toEqual(d.related?.url)
    if (d.note) expect(r?.text).toContain(d.note)
  }
  const state = watch.getByRole('combobox', { name: 'Jurisdiction' })
  const compound = watch.getByRole('combobox', { name: 'Compound' })
  await watch.getByRole('combobox', { name: 'State documents' }).selectOption('direct')
  await page.setViewportSize({ width: 320, height: 740 })
  for (const [code, slug, label] of [
    ['AK', 'ayahuasca', 'Ayahuasca'],
    ['AL', 'esketamine', 'Esketamine'],
  ]) {
    await state.selectOption(code)
    await compound.selectOption(slug)
    await expect(watch.locator('.guide-source')).toContainText('Named in guidance · ' + label)
    await expect(watch.locator('.law-source .hit-list span')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  }
})

test('Georgia conditions and New Mexico session checks show their evidence on mobile', async ({
  page,
}) => {
  if (process.env.LIVE_PAGES === '1' && !live) await page.route(dailyURL, (r) => r.abort())
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto(route + '?view=laws&state=GA')
  const watch = page.locator('.watch')
  await expect(watch).toHaveAttribute('data-origin', live ? 'daily' : 'bundled')
  const monitor = watch.locator('[data-monitor="GA382"]')
  await expect(monitor).toContainText('July 1, 2026')
  await expect(monitor.locator('.condition')).toHaveCount(2)
  await expect(monitor.locator('.condition').first()).toContainText('Lysergide tartrate')
  await expect(monitor.locator('.condition').last()).toContainText('Crystalline polymorph psilocybin')
  for (const [key, expected] of [
    ['GACODE', 8],
    ['GA382', 8],
    ['NM219', 7],
  ] as const) {
    if (key === 'NM219') await watch.getByRole('combobox', { name: 'Jurisdiction' }).selectOption('NM')
    const source = watch.locator('[data-monitor="' + key + '"]')
    await source.locator('summary').click()
    const refs = source.locator('.law-references a')
    expect(await refs.count()).toBeGreaterThanOrEqual(expected)
    await expect(refs.first()).toBeVisible()
    expect(
      (await refs.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('href')))).every((url) =>
        url?.startsWith('https://'),
      ),
    ).toBe(true)
    if (key === 'GA382') await expect(source.locator('details')).toContainText('Drugs@FDA')
    if (key === 'NM219') await expect(source).toContainText('special session')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  }
})
