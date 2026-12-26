import { defineConfig } from '@playwright/test'
const pagesURL = process.env.PAGES_URL?.trim()
const baseURL = pagesURL ? pagesURL.replace(/\/+$/, '') + '/' : 'http://127.0.0.1:3417'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  timeout: pagesURL ? 120000 : 45000,
  expect: { timeout: pagesURL ? 15000 : 5000 },
  workers: 2,
  use: {
    baseURL,
    browserName: 'chromium',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    viewport: { width: 1360, height: 900 },
  },
  webServer: pagesURL
    ? undefined
    : {
        command: 'npm start -- --hostname 127.0.0.1 --port 3417',
        url: baseURL,
        env: {
          LLM_BASE_URL: '',
          LLM_API_KEY: '',
          LLM_MODEL: '',
          LEGISCAN_API_KEY: '',
          OPENSTATES_API_KEY: '',
          NEXT_TELEMETRY_DISABLED: '1',
        },
      },
})
