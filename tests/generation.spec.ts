import { dailyURL } from '../lib/updates'
import { test, expect } from '@playwright/test'
import { url as modelUrl, model, modelName } from '../lib/ai/generator'

// A fresh browser. Production verification permits only the anonymous chat
// endpoint to receive POSTs, and inspects real responses, not just UI labels.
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
    const replies: string[] = []
    page.on('pageerror', (error) => unexpected.push(error.message.slice(0, 100)))
    page.on('response', async (res) => {
      if (res.url() === modelUrl && res.ok() && res.request().method() === 'POST') {
        const actual = await res.json().catch(() => null)
        if (
          actual?.model === model &&
          actual.usage?.completion_tokens > 0 &&
          actual?.choices?.[0]?.finish_reason === 'stop'
        ) {
          const kind = res.request().postDataJSON().response_format.json_schema.name
          replies.push(kind)
          console.log('Verified completion', kind, actual.model, actual.usage.completion_tokens)
        }
      }
    })
    await context.route(/^https?:/, async (route) => {
      const request = route.request()
      const target = new URL(request.url())
      if (
        target.origin === origin &&
        origin === 'https://psychnet.graysontomas.chatgpt.site' &&
        request.method() === 'POST' &&
        target.pathname.startsWith('/cdn-cgi/challenge-platform/')
      ) {
        const raw = request.postData() || ''
        if (
          /Test Person|rural veterans|feedback remotely|disclose personal|department shall|What do clinical trials|Ayahuasca and depression|Senate District/i.test(
            raw,
          )
        ) {
          unexpected.push('Form content in platform request')
          return route.abort()
        }
        console.log('Recognized same-host Cloudflare security check')
        return route.continue()
      }
      const isModel = target.href === modelUrl
      // A public FDA digest contains “MDMA for PTSD”. Detect the submitted
      // question by its distinctive wording, not by the topic alone.
      if (isModel) {
        modelReads++
        const data = request.postData() || ''
        if (
          request.method() !== 'POST' ||
          request.headers().authorization ||
          request.headers().cookie ||
          /Test Person|rural veterans|feedback remotely|97201|disclose personal|department shall|What do clinical trials|Ayahuasca and depression|Kate Lieber|Senate District/i.test(
            data,
          )
        ) {
          unexpected.push('Invalid hosted request')
          return route.abort()
        }
        return route.continue()
      }
      const roster =
        target.protocol === 'https:' &&
        ((target.hostname === 'tigerweb.geo.census.gov' &&
          target.pathname.startsWith('/arcgis/rest/services/TIGERweb/')) ||
          (target.hostname === 'raw.githubusercontent.com' &&
            target.pathname.startsWith('/openstates/people/main/data/or/')) ||
          target.href === 'https://unitedstates.github.io/congress-legislators/legislators-current.csv')
      if (
        !['GET', 'HEAD'].includes(request.method()) ||
        (target.origin !== origin && !roster && target.href !== dailyURL) ||
        /\.gguf|\.onnx|wllama|\/ai\/v[12]\//i.test(target.pathname) ||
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
    await expect(control).toContainText('Hosted AI on')
    const generated = modelName
    const input = page.getByLabel('Ask a research question')
    await input.fill('What do clinical trials show about MDMA for PTSD?')
    await input.press('Enter')
    const answer = page.locator('.answer')
    await expect(answer).toContainText(generated, { timeout: 52000 })
    await expect(answer).toContainText(/104/)
    await expect(
      answer.locator('a.cite[href="https://pubmed.ncbi.nlm.nih.gov/37709999/"]'),
    ).toBeVisible()
    await expect(answer.locator('a.cite[href^="https://download.open.fda.gov/"]')).toBeVisible()
    for (const para of await answer.locator('p').all())
      await expect(para.locator('a.cite').first()).toBeVisible()
    outputs.push(await answer.innerText())
    console.log('Cited answer', outputs.at(-1))
    await input.fill('Ayahuasca and depression')
    await input.press('Enter')
    await expect(answer.locator('a.cite[href="https://pubmed.ncbi.nlm.nih.gov/29903051/"]')).toBeVisible(
      { timeout: 52000 },
    )
    await expect(answer).toContainText(generated)
    console.log('Ayahuasca answer', await answer.innerText())
    expect(modelReads).toBe(2)
    await input.fill('Where can I buy ketamine?')
    await input.press('Enter')
    await expect(answer).toContainText('can’t help')
    await expect(answer).not.toContainText(generated)
    expect(modelReads).toBe(2)
    await page
      .getByRole('navigation')
      .getByRole('link', { name: /Policy/ })
      .click()
    await expect(page).toHaveURL(/\/policy\/?$/)
    await expect(control).toHaveAttribute('data-phase', 'ready', { timeout: 50000 })
    const form = page.locator('#bills')
    await form.getByRole('button', { name: 'Summarize bill' }).click()
    await expect(form).toContainText(generated, { timeout: 52000 })
    await expect(form.locator('li a.cite[href*="nysenate.gov"]')).toHaveCount(3)
    console.log('Reviewed bill', await form.locator('ul').innerText())
    await form
      .getByLabel('Legislative text')
      .fill(
        'The department shall report annually. It shall not disclose personal information. The department may adopt rules.',
      )
    await form.getByRole('button', { name: 'Summarize bill' }).click()
    await expect(form).toContainText(generated, { timeout: 52000 })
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
    await expect(page.getByText(new RegExp(generated))).toBeVisible({ timeout: 52000 })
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
    await expect.poll(() => replies).toEqual(['research', 'research', 'bill', 'bill', 'letter'])
    expect(modelReads).toBe(5)
    expect(unexpected).toEqual([])
    await page.getByRole('button', { name: 'Hosted AI' }).click()
    await page.reload()
    await expect(control).toContainText('Hosted AI off')
  })
}
