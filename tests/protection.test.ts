import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Frame, Request } from '@playwright/test'
import { dailyURL } from '../lib/updates'
import { blockedByTest, HostEvidence, project, site } from './host-protection'
import { classify } from './read-policy'

// Synthetic request metadata only. No requests are sent by these tests.
const other = 'https://graytomas11-crypto.github.io/PsychNet/'
const host = site + '/cdn-cgi/challenge-platform/'
const start = host + 'scripts/jsd/main.js?fixture'
const asset = host + 'h/g/scripts/jsd/aaaaaaaaaaaa/main.js?fixture'
const destination = host + 'h/g/jsd/oneshot/aaaaaaaaaaaa/fixture/bbbbbbbbbbbbbbbb'
const main = { url: () => project, parentFrame: () => null } as Frame
const child = { url: () => 'about:blank', parentFrame: () => main } as Frame
const headers = { origin: site, 'content-type': 'text/plain;charset=UTF-8' }
function request(url = destination, method = 'POST', details: Partial<Request> = {}) {
  return {
    url: () => url,
    method: () => method,
    frame: () => child,
    headers: () => headers,
    resourceType: () => 'xhr',
    postDataBuffer: () => Buffer.from('fixture'),
    isNavigationRequest: () => false,
    redirectedFrom: () => null,
    serviceWorker: () => null,
    ...details,
  } as Request
}

test('Only approved reads can leave the browser, including on the protected host', () => {
  for (const base of [project, other]) {
    for (const method of ['POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS', 'TRACE']) {
      for (const url of [base, base + 'updates/', dailyURL, 'https://other.invalid/'])
        assert.equal(classify(request(url, method), main, base, true), 'deny')
    }
    for (const method of ['GET', 'HEAD']) {
      assert.equal(classify(request(base, method), main, base, false), 'read')
      assert.equal(classify(request(dailyURL, method), main, base, true), 'read')
      assert.equal(classify(request(dailyURL, method), main, base, false), 'deny')
      assert.equal(classify(request('https://other.invalid/', method), main, base, true), 'deny')
      for (const needle of [
        'Test+Person',
        'Our%20town',
        'ketamine',
        'depression',
        'disclose%20personal',
        '%G0',
      ])
        assert.equal(classify(request(base + '?text=' + needle, method), main, base, true), 'deny')
    }
  }
})
test('Challenge classification is restricted to a single live project, frame, method and endpoint', () => {
  assert.equal(classify(request(), main, project, true), 'challenge')
  assert.equal(classify(request(), main, project, false), 'deny')
  assert.equal(classify(request(), main, other, true), 'deny')
  assert.equal(classify(request(), main, site + '/', true), 'deny')
  for (const invalid of [
    request(destination + '?extra=1'),
    request(destination + '#frag'),
    request(destination + '/extra'),
    request(start),
    request(destination.replace('oneshot', 'another')),
    request(destination.replace('https:', 'http:')),
    request(destination.replace('https://', 'https://user@')),
    request(destination.replace(site, site + '.example.org')),
    request(destination, 'PUT'),
    request(destination, 'POST', { frame: () => main }),
    request(destination, 'POST', { resourceType: () => 'fetch' }),
    request(destination, 'POST', { redirectedFrom: () => request() }),
    request(destination, 'POST', { headers: () => ({ ...headers, authorization: 'fixture' }) }),
    request(destination, 'POST', { headers: () => ({ ...headers, origin: 'null' }) }),
    request(destination, 'POST', { postDataBuffer: () => Buffer.from('Test%20Person') }),
    request(destination, 'POST', { postDataBuffer: () => Buffer.alloc(65537) }),
    request(destination, 'POST', { postDataBuffer: () => null }),
  ])
    assert.equal(classify(invalid, main, project, true), 'deny')
})

type Event = Parameters<HostEvidence['requested']>[0]
const script: Event = {
  requestId: 'script',
  frameId: 'child',
  loaderId: 'navigation',
  documentURL: 'about:blank',
  type: 'Script',
  request: { url: start, method: 'GET' },
  initiator: { type: 'script', stack: { callFrames: [{ url: project }] } },
}
const post: Event = {
  ...script,
  requestId: 'write',
  type: 'XHR',
  request: { url: destination, method: 'POST' },
  initiator: { type: 'script', stack: { callFrames: [{ url: start }] } },
}
const blocked = 'net::ERR_BLOCKED_BY_CLIENT.Inspector'
function observed(status = 200, url = asset) {
  const evidence = new HostEvidence()
  evidence.requested(script)
  evidence.requested({
    ...script,
    request: { url, method: 'GET' },
    redirectResponse: { url: start, status: 302 },
  })
  evidence.response('script', 'child', 'navigation', url, status, 'application/javascript')
  return evidence
}

test('One request needs both an observed script chain and a matching browser block', () => {
  const e = observed()
  e.requested(post)
  assert.equal(e.count(destination), 0)
  e.failed('unrelated', blocked)
  assert.equal(e.count(destination), 0)
  e.failed('write', blocked)
  assert.equal(e.count(destination), 1)
  e.failed('write', blocked)
  assert.equal(e.count(destination), 1)
})
test('The same destination without verified script, frame and initiator evidence cannot pass', () => {
  for (const evidence of [new HostEvidence(), observed(403), observed(200, other + 'main.js')]) {
    evidence.requested(post)
    evidence.failed('write', blocked)
    assert.equal(evidence.count(destination), 0)
  }
  for (const override of [
    { frameId: 'elsewhere' },
    { loaderId: 'new-document' },
    { documentURL: project },
    { type: 'Fetch' },
    { initiator: { type: 'script' } },
    { initiator: { type: 'script', stack: { callFrames: [{ url: start }, { url: project }] } } },
    { redirectResponse: { url: project, status: 302 } },
  ]) {
    const e = observed()
    e.requested({ ...post, ...override })
    e.failed('write', blocked)
    assert.equal(e.count(destination), 0)
  }
})
test('Navigation cancellation cannot substitute for a browser-confirmed block', () => {
  const e = observed()
  const cancelled = 'net::ERR_ABORTED'
  assert.equal(blockedByTest(cancelled), false)
  e.requested(post)
  e.failed('write', cancelled)
  e.failed('write', blocked)
  assert.equal(e.count(destination), 0)
})
test('Neither a network timeout nor a received response is a confirmed test block', () => {
  const e = observed()
  e.requested(post)
  e.failed('write', 'net::ERR_TIMED_OUT')
  assert.equal(e.count(destination), 0)
  e.requested({ ...post, requestId: 'sent' })
  e.response('sent', 'child', 'navigation', destination, 200, 'text/plain')
  e.failed('sent', blocked)
  assert.equal(e.count(destination), 0)
})
