import { test, expect } from '@playwright/test'
import { url as modelUrl } from '../lib/ai/generator'

// Explicit opt-in for the large public model. Use a fresh browser profile
// without API keys, test fixtures, preset weights or simulated responses.
if (process.env.PAGES_URL && process.env.LIVE_PAGES === '1' && process.env.LIVE_GENERATION === '1') {
  test('generate cited science, a bill summary and a constituent message on the published build', async ({
    page,
    context,
    baseURL,
  }) => {
    test.setTimeout(620000)
    const unexpected: string[] = []
    const origin = new URL(baseURL!).origin
    const outputs: string[] = []
    let modelReads = 0
    let runtime = false
    page.on('pageerror', (error) => unexpected.push(error.message.slice(0, 100)))
    page.on('response', (res) => {
      const path = new URL(res.url()).pathname
      if (path.endsWith('/ai/v2/wllama.wasm') && res.ok()) runtime = true
    })
    await context.route(/^https?:/, async (route) => {
      const request = route.request()
      const target = new URL(request.url())
      const isModel = target.href === modelUrl
      if (isModel) modelReads++
      const roster =
        target.protocol === 'https:' &&
        ((target.hostname === 'tigerweb.geo.census.gov' &&
          target.pathname.startsWith('/arcgis/rest/services/TIGERweb/')) ||
          (target.hostname === 'raw.githubusercontent.com' &&
            target.pathname.startsWith('/openstates/people/main/data/or/')) ||
          target.href === 'https://unitedstates.github.io/congress-legislators/legislators-current.csv')
      if (
        !['GET', 'HEAD'].includes(request.method()) ||
        (target.origin !== origin && !roster && !isModel && !target.hostname.endsWith('.cdn.hf.co')) ||
        /Test Person|rural veterans|disclose personal|MDMA for PTSD/i.test(
          decodeURIComponent(target.href),
        )
      ) {
        unexpected.push(request.method() + ' ' + target.hostname)
        return route.abort()
      }
      return route.continue()
    })
    await page.goto('./', { waitUntil: 'networkidle' })
    const control = page.locator('.model-control')
    expect(modelReads).toBe(0)
    await page.getByRole('button', { name: 'Enable generative AI' }).click()
    await expect(control).toHaveAttribute('data-phase', /^(ready|error)$/, { timeout: 485000 })
    await expect(control).toHaveAttribute('data-phase', 'ready')
    expect(modelReads).toBe(1)
    expect(runtime).toBeTruthy()
    console.log('Model loaded', await control.innerText())
    const generated = 'Qwen2.5 · Generated on device'
    const input = page.getByLabel('Ask a research question')
    await input.fill('What do clinical trials show about MDMA for PTSD?')
    await input.press('Enter')
    const answer = page.locator('.answer')
    await expect(answer).toContainText(generated, { timeout: 105000 })
    await expect(answer).toContainText(/104/)
    await expect(
      answer.locator('a.cite[href="https://pubmed.ncbi.nlm.nih.gov/37709999/"]'),
    ).toBeVisible()
    await expect(answer.locator('a.cite[href^="https://download.open.fda.gov/"]')).toBeVisible()
    for (const para of await answer.locator('p').all())
      await expect(para.locator('a.cite').first()).toBeVisible()
    outputs.push(await answer.innerText())
    console.log('Cited answer', outputs.at(-1))
    await input.fill('Where can I buy ketamine?')
    await input.press('Enter')
    await expect(answer).toContainText('can’t help')
    await expect(answer).not.toContainText(generated)
    await page
      .getByRole('navigation')
      .getByRole('link', { name: /Policy/ })
      .click()
    await expect(page).toHaveURL(/\/policy\/?$/)
    await expect(control).toHaveAttribute('data-phase', 'ready', { timeout: 50000 })
    const form = page.locator('#bills')
    await form
      .getByLabel('Legislative text')
      .fill(
        'The department shall report annually. It shall not disclose personal information. The department may adopt rules.',
      )
    await form.getByRole('button', { name: 'Summarize bill' }).click()
    await expect(form).toContainText(generated, { timeout: 105000 })
    await expect(form.locator('li')).toHaveCount(3)
    await expect(form).toContainText('must not disclose')
    await expect(form).toContainText('Committee status unknown')
    outputs.push(await form.locator('ul').innerText())
    console.log('Pasted bill', outputs.at(-1))
    await page.getByRole('navigation').getByRole('link', { name: /Civic/ }).click()
    await expect(page).toHaveURL(/\/civic\/?$/)
    await expect(control).toHaveAttribute('data-phase', 'ready', { timeout: 50000 })
    await page.getByLabel('ZIP code', { exact: true }).fill('97201')
    await page.getByLabel('Find representatives').click()
    await page
      .getByRole('radio', { name: /State .*Senator / })
      .first()
      .check()
    await page.getByLabel('Your name (optional)').fill('Test Person')
    await page
      .getByLabel('Why this matters to you')
      .fill('I want rural veterans to be able to give public feedback remotely.')
    await page.getByText('Generate draft').click()
    await expect(page.getByText(new RegExp(generated))).toBeVisible({ timeout: 105000 })
    const draft = await page.getByRole('textbox', { name: 'Message', exact: true }).inputValue()
    expect(draft).toMatch(/Dear Senator .*OR State Senate District/s)
    expect(draft).toContain('rural veterans')
    expect(draft).toContain('Test Person')
    expect(draft).toMatch(/Please .+ legislative hearing.+\?/)
    outputs.push(draft)
    console.log('Unsent outreach', draft)
    // Check the link only, never launch an email client.
    await expect(page.getByRole('link', { name: 'Open email app' })).toHaveAttribute('href', /^mailto:/)
    expect(outputs).toHaveLength(3)
    if ((await control.innerText()).includes('On device')) {
      await page.reload()
      await expect(control).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
      expect(modelReads).toBe(1)
      console.log('Restored verified cached weights without re-downloading')
    }
    await page.getByRole('button', { name: 'Remove model' }).click()
    await expect(control).toHaveAttribute('data-phase', 'off')
    expect(unexpected).toEqual([])
  })
}
