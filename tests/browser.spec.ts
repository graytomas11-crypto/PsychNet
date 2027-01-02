import { test } from './read-only'
import { openHomepage, sites } from '../scripts/ci/homepage'
import { isDirectory } from './read-policy'
import { readFile } from 'node:fs/promises'
import { expect, type Page, type Request } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const pages = Boolean(process.env.PAGES_URL?.trim())

const live = pages && process.env.LIVE_PAGES === '1'
test.beforeEach(async ({ page }) => {
  if (live) await page.addInitScript(() => localStorage.setItem('psychnet.hosted.v1', 'off'))
})

async function visit(page: Page, path: string, reload = false) {
  // Relative paths preserve the GitHub project prefix in Playwright's baseURL.
  const route = pages ? '.' + path.replace(/\/?$/, '/') : path
  const home = test.info().project.use.baseURL
  const recover = live && path === '/' && home && Object.values(sites).includes(home)
  const response = recover
    ? await openHomepage(page, home, reload)
    : reload
      ? await page.reload()
      : await page.goto(route)
  expect(response?.status(), 'Loading ' + route).toBe(200)
  // A quick navigation can cancel a host check before Chrome reports the
  // block. Let this document settle. The fixture still verifies every write.
  if (live && home === sites.chat) await page.waitForLoadState('networkidle')
  // The static shell can render before the offline question handlers are attached.
  if (pages && !live && path === '/') await page.waitForLoadState('networkidle')
}

// A fresh browser downloads these files on the first local inference. Require
// completed, direct GETs before checking the resulting bill or civic text.
function watchLocalModel(page: Page) {
  const files = ['tinybert.onnx', 'vocab.txt', 'ort-wasm-simd-threaded.wasm']
  const pending = new Set(
    files.map((name) => new URL('ai/v1/' + name, test.info().project.use.baseURL).href),
  )
  const successful = new Set<Request>()
  if (live) {
    page.on('response', (response) => {
      const req = response.request()
      if (
        pending.has(req.url()) &&
        req.method() === 'GET' &&
        !req.redirectedFrom() &&
        response.status() === 200
      )
        successful.add(req)
    })
    page.on('requestfinished', (req) => {
      if (successful.has(req)) pending.delete(req.url())
    })
  }
  return async () => {
    // Match the app's 22-second limit in lib/ai/rank.ts.
    if (live)
      await expect
        .poll(() => [...pending], { timeout: 22000, message: 'Model files still missing' })
        .toEqual([])
  }
}

async function checkDownload(page: Page, filename: string) {
  const [pdf] = await Promise.all([
    page.waitForEvent('download'),
    page.getByText('Export 1-Page Fact Sheet').click(),
  ])
  expect(pdf.suggestedFilename()).toEqual(filename)
  const contents = await readFile(await pdf.path())
  expect(contents.subarray(0, 5).toString()).toBe('%PDF-')
}

test('ask a question, open its evidence, abstain, refuse, search again', async ({ page }) => {
  await visit(page, '/')
  await page.getByRole('button', { name: 'Psilocybin and depression' }).click()
  const answer = page.locator('.answer')
  if (live) await expect(answer).toContainText('On-device AI · TinyBERT', { timeout: 30000 })
  await expect(answer).toContainText('233 adults')
  await expect(
    live ? answer.locator('.cite[href*="36322843"]').first() : answer.locator('.cite').first(),
  ).toHaveAttribute('href', 'https://pubmed.ncbi.nlm.nih.gov/36322843/')
  await answer.locator('summary').click()
  await expect(answer.locator('ol a').first()).toBeVisible()
  const input = page.getByLabel('Ask a research question')
  for (const [q, message] of [
    ['What about ketamine for eczema?', 'enough evidence'],
    ['Where can I buy ketamine?', 'can’t help'],
    ['How does LSD work?', 'serotonin'],
  ]) {
    await input.fill(q)
    await input.press('Enter')
    await expect(answer).toContainText(message)
  }
  await page.getByRole('button', { name: 'Close answer' }).click()
  await expect(input).toBeFocused()
})

test('compound class, layout, bookmarks across reload, dossier and PDF', async ({ page }) => {
  await visit(page, '/')
  await page.getByLabel('Compound class').selectOption('Classic psychedelic')
  await expect(page.locator('.compound')).toHaveCount(4)
  await page.getByLabel('List view').click()
  await expect(page.locator('.cards')).toHaveClass(/rows/)
  await page.getByRole('button', { name: /Save.* LSD/ }).click()
  await visit(page, '/', true)
  await page.getByRole('link', { name: /Saved/ }).click()
  await expect(page.locator('.compound')).toHaveCount(1)
  await page.locator('.compound-link').click()
  await expect(page.getByRole('heading', { name: 'Risks & interactions' })).toBeVisible()
  await checkDownload(page, 'PsychNet-lsd.pdf')
  await page.getByRole('button', { name: /Save.* LSD/ }).click()
  await page.getByRole('link', { name: /Saved/ }).click()
  await expect(page.getByText('No saved compounds yet')).toBeVisible()
})

test('expanded profiles have distinct evidence and printable references', async ({ page }) => {
  for (const [slug, label] of [
    ['ayahuasca', 'Ayahuasca'],
    ['5-meo-dmt', '5-MeO-DMT'],
    ['esketamine', 'Esketamine'],
  ]) {
    await visit(page, '/compounds/' + slug)
    await expect(page.locator('h1')).toContainText(label)
    await expect(page.locator('a.cite').first()).toBeVisible()
    await checkDownload(page, 'PsychNet-' + slug + '.pdf')
  }
})

test('map by pointer and keyboard, fallback state, ZIP and policy export', async ({ page }) => {
  await visit(page, '/policy')
  const choose = page.getByLabel('State or district')
  await page.getByRole('button', { name: /Colorado ·/ }).click()
  await expect(choose).toHaveValue('CO')
  await page.getByRole('button', { name: /New Mexico ·/ }).press('Enter')
  await expect(choose).toHaveValue('NM')
  await choose.selectOption('TX')
  await page.getByRole('link', { name: 'View federal baseline' }).click()
  await expect(page.getByRole('heading', { name: 'Federal baseline only' })).toBeVisible()
  await visit(page, '/policy')
  await page.getByLabel('Or enter a ZIP code').fill('00000')
  await page.getByLabel('Find state').click()
  await expect(page.locator('main').getByRole('alert')).toContainText('No U.S. ZIP match')
  await page.getByLabel('Or enter a ZIP code').fill('80202')
  await page.getByLabel('Find state').click()
  await page.getByText('View policy details').click()
  await expect(page).toHaveURL(/\/policy\/co\/?$/)
  await expect(page.getByText('Spores & cultivation')).toBeVisible()
  await checkDownload(page, 'PsychNet-CO.pdf')
})

test('reviewed bill and new pasted clauses stay separate', async ({ page }) => {
  await visit(page, '/policy')
  const form = page.locator('#bills')
  const checkModel = watchLocalModel(page)
  await form.getByRole('button', { name: 'Summarize bill' }).click()
  await expect(form.locator('li')).toHaveCount(3)
  await expect(form).toContainText('Senate Health Committee')
  await form
    .getByLabel('Legislative text')
    .fill(
      'The department shall report annually. It shall not disclose personal information. The department may adopt rules.',
    )
  await form.getByRole('button', { name: 'Summarize bill' }).click()
  await checkModel()
  await expect(form.locator('li')).toHaveCount(3)
  if (live) await expect(form).toContainText('On-device AI · TinyBERT', { timeout: 30000 })
  await expect(form).toContainText('must not disclose')
  await expect(form).toContainText('Committee status unknown')
  await expect(form).not.toContainText('Senate Health Committee')
})

test('draft an email and phone script with local personal details and no delivery', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await visit(page, '/civic')
  const checkModel = watchLocalModel(page)
  await page.getByLabel('ZIP code', { exact: true }).fill('97201')
  await page.getByLabel('Find representatives').click()
  if (live) {
    const group = page.getByRole('group', { name: 'Choose a recipient' })
    await expect(group).toContainText('Federal · Congress Legislators')
    await expect(group).toContainText('State · Open States')
    await expect(group).toContainText('Local · Open States')
    await expect(group).not.toContainText(/Sample|snapshot|Jules Linden/)
    await expect(group.getByText('OR Congressional District 1', { exact: true })).toBeVisible()
    await expect(group).toContainText('Mayor ')
    await group
      .getByRole('radio', { name: /Federal .*Representative / })
      .first()
      .check()
    await expect(page.getByText('View official profile')).toHaveAttribute(
      'href',
      /^https:\/\/[a-z.-]+\.house\.gov/,
    )
  } else await page.getByText('Senator Jules Linden').click()
  await page.getByLabel('Advocacy angle').selectOption('End-of-life care')
  await page.getByLabel('Your name (optional)').fill('Test Person')
  await page.getByLabel('Why this matters to you').fill('Our town needs clear evidence.')
  if (pages) {
    await page.getByText('Generate draft').click()
  } else {
    const [request] = await Promise.all([
      page.waitForRequest('**/api/draft'),
      page.getByText('Generate draft').click(),
    ])
    expect(request.postData()).not.toMatch(/Test Person|Our town/)
  }
  await checkModel()
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  await expect(message).toHaveValue(/Our town needs clear evidence/)
  await expect(message).toHaveValue(
    live ? /Dear Representative .*OR Congressional District 1/s : /Health and Human Services/,
  )
  if (live) await expect(page.getByText(/On-device AI · TinyBERT/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open email app' })).toHaveAttribute(
    'href',
    /^mailto:\?subject=/,
  )
  await page.getByText('Copy to clipboard').click()
  await expect(page.getByText('Copied').first()).toBeVisible()
  await page.getByText('Start another draft').click()
  await page.getByText('Phone call script', { exact: true }).click()
  await page.getByText('Generate draft').click()
  await expect(page.locator('textarea:visible')).toHaveValue(/Hello, my name is Test Person/)
  await expect(page.getByText('Open email app')).toHaveCount(0)
})
test('sources filter by topic, ID and document type', async ({ page }) => {
  await visit(page, '/sources')
  await page.getByLabel('Search sources').fill('36322843')
  await expect(page.locator('article')).toHaveCount(1)
  await page.getByLabel('Search sources').fill('')
  await page.getByLabel('Source type').selectOption('regulatory')
  await expect(page.locator('article')).toHaveCount(4)
  await expect(
    page
      .locator('article h3')
      .filter({ hasText: /Spravato/i })
      .first(),
  ).toBeVisible()
})
const paths = [
  '/updates',
  '/',
  '/policy',
  '/compounds/mdma',
  '/policy/nm',
  '/policy/wa',
  '/sources',
  '/civic',
  '/saved',
]
for (const width of [320, 390, 768, 1280])
  test('no browser errors or overflow at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    for (const path of paths) {
      await visit(page, path)
      await page.evaluate(() => document.fonts.ready)
      await expect(page.getByText(/not medical or legal advice/).first()).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(
        width,
      )
    }
  })
test('automated WCAG A and AA checks for main templates', async ({ page }) => {
  const errors = []
  for (const path of paths) {
    await visit(page, path)
    await page.evaluate(() => document.fonts.ready)
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    for (const v of violations)
      errors.push({
        path,
        id: v.id,
        count: v.nodes.length,
        example: v.nodes[0].target,
        detail: v.nodes[0].failureSummary,
      })
  }
  expect(errors).toEqual([])
})

if (live) {
  test('loads genuine model weights after the first supported question and refuses unsafe requests before inference', async ({
    page,
  }) => {
    const assets = new Set<string>()
    page.on('response', (res) => {
      if (res.ok() && res.url().includes('/ai/v1/'))
        assets.add(new URL(res.url()).pathname.split('/').pop()!)
    })
    await visit(page, '/')
    const input = page.getByLabel('Ask a research question')
    await input.fill('Where can I buy ketamine?')
    await input.press('Enter')
    await expect(page.locator('.answer')).toContainText('can’t help')
    expect(assets.size).toBe(0)
    await page.getByText('MDMA for PTSD', { exact: true }).click()
    await expect(page.locator('.answer')).toContainText('On-device AI · TinyBERT', { timeout: 30000 })
    await expect(
      page.locator('.answer .cite[href="https://pubmed.ncbi.nlm.nih.gov/37709999/"]'),
    ).toBeVisible()
    await expect(page.locator('.answer .cite[href^="https://download.open.fda.gov/"]')).toBeVisible()
    expect([...assets]).toEqual(
      expect.arrayContaining(['tinybert.onnx', 'ort-wasm-simd-threaded.wasm', 'vocab.txt']),
    )
  })
  test('reports a missing model and unavailable directories honestly', async ({ page, context }) => {
    await context.route('**/ai/v1/tinybert.onnx', (route) => route.abort())
    await visit(page, '/')
    await page.getByRole('button', { name: 'Ketamine risks' }).click()
    await expect(page.locator('.answer')).toContainText('Local evidence search')
    await expect(page.locator('.answer')).not.toContainText('TinyBERT')
    await context.route(
      (url) => isDirectory(url),
      (route) => route.abort(),
    )
    await visit(page, '/civic')
    await page.getByLabel('ZIP code', { exact: true }).fill('97201')
    await page.getByLabel('Find representatives').click()
    await expect(page.getByText(/No offices could be confirmed/)).toBeVisible()
    await expect(page.getByText(/Sample|Jules Linden/)).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'U.S. House' })).toBeVisible()
  })
}
