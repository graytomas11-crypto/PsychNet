import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lawbook } from '../scripts/updates/california'
import { byteLimit, challengePage, failureSummary, maxText } from '../scripts/updates/law-request'

test('Only the registered California Board PDF has a larger download allowance', () => {
  assert.equal(byteLimit(lawbook), 64_000_000)
  assert.equal(maxText, 20_000_000)
  for (const url of [lawbook + '?other=true', lawbook.replace('www.', 'copy.'), lawbook + '.txt'])
    assert.equal(byteLimit(url), maxText)
})

test('Law failures identify the origin, redirected host and HTTP status without request details', () => {
  const url = 'https://billstatus.lbo.ms.gov/sessions/2026?codeSection=example'
  const target = new URL('https://other.test/deny?token=private')
  target.username = 'fixture-user'
  target.password = 'fixture-value'
  const stderr = 'curl: (22) blocked\nPsychNet-Download 403 ' + target.href + '\n'
  assert.equal(failureSummary(url, stderr, 22), 'billstatus.lbo.ms.gov to other.test HTTP 403 curl 22')
  assert.equal(
    failureSummary(url, 'PsychNet-Download 429 ' + url, 22),
    'billstatus.lbo.ms.gov HTTP 429 curl 22',
  )
  assert.equal(
    failureSummary(url, 'PsychNet-Download 000 ' + url, 28),
    'billstatus.lbo.ms.gov no HTTP response timeout',
  )
  assert.equal(
    failureSummary(lawbook, 'PsychNet-Download 200 ' + lawbook, 63),
    'www.pharmacy.ca.gov HTTP 200 size limit',
  )
  assert.equal(
    failureSummary(url, 'untrusted\n::error::details', 'secret'),
    'billstatus.lbo.ms.gov no HTTP response transport error',
  )
})

test('Explicit browser challenge pages are rejected even under HTTP 200', () => {
  for (const title of ['Just a moment...', 'Access Denied', 'Attention Required! | Cloudflare'])
    assert.ok(challengePage(Buffer.from(`<html lang="en"><head><title>${title}</title></head></html>`)))
  assert.equal(
    challengePage(
      Buffer.from(
        '<html><title>Session</title><body>Access denied by law<script src="/cdn-cgi/test.js"></script></body></html>',
      ),
    ),
    false,
  )
})
