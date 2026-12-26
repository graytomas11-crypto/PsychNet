// Evidence for the hosting service's JavaScript check. This module has no
// authority to send requests. Only the read-only fixture decides routing.
import type { CDPSession } from '@playwright/test'

export const site = 'https://psychnet.graysontomas.chatgpt.site'
export const project = site + '/PsychNet/'
const platform = site + '/cdn-cgi/challenge-platform/'
const bootstrap = platform + 'scripts/jsd/main.js'
const script = /^h\/g\/scripts\/jsd\/[a-z0-9]{12}\/main\.js$/i
const endpoint = /^h\/g\/jsd\/oneshot\/[a-z0-9]{12}\/[A-Za-z0-9_.:-]{1,256}\/[a-z0-9]{16}$/

// No query, credentials, fragments, redirects, alternate origins or spellings.
export function isEndpoint(url: string) {
  return url.startsWith(platform) && endpoint.test(url.slice(platform.length)) && !url.includes('/../')
}

type Initiation = {
  requestId: string
  frameId?: string
  loaderId: string
  documentURL: string
  type?: string
  request: { url: string; method: string }
  initiator: { type: string; stack?: { callFrames: { url: string }[] } }
  redirectResponse?: { url: string; status: number }
}

type Script = {
  frame: string
  loader: string
  original: string
  final?: string
  loaded: boolean
}

function inDocument(s: Script, frame: string | undefined, loader: string) {
  return s.frame === frame && s.loader === loader
}

// Require a successful script response and the browser's initiator stack
// in that exact child document. No pathname-only classification. Dynamic
// URLs are compared in memory and never attached to test reports.
export class HostEvidence {
  private scripts = new Map<string, Script>()
  private posts = new Map<string, string>()
  private confirmed = new Map<string, number>()
  requested(e: Initiation) {
    const { requestId, frameId, loaderId, request, initiator } = e
    if (!frameId || !loaderId || e.documentURL !== 'about:blank') return
    const frames = initiator.stack?.callFrames
    if (e.type === 'Script' && request.method === 'GET') {
      const url = request.url.split('?')[0]
      if (
        url === bootstrap &&
        !e.redirectResponse &&
        initiator.type === 'script' &&
        frames?.some((frame) => frame.url.startsWith(project))
      ) {
        this.scripts.set(requestId, {
          frame: frameId,
          loader: loaderId,
          original: request.url,
          loaded: false,
        })
        return
      }
      const entry = this.scripts.get(requestId)
      if (!entry) return
      if (
        !entry.final &&
        inDocument(entry, frameId, loaderId) &&
        e.redirectResponse?.url === entry.original &&
        e.redirectResponse.status === 302 &&
        url.startsWith(platform) &&
        script.test(url.slice(platform.length))
      ) {
        entry.final = request.url
      } else this.scripts.delete(requestId)
      return
    }
    if (
      e.type !== 'XHR' ||
      request.method !== 'POST' ||
      !isEndpoint(request.url) ||
      e.redirectResponse ||
      initiator.type !== 'script' ||
      !frames?.length
    )
      return
    for (const s of this.scripts.values()) {
      if (
        s.loaded &&
        inDocument(s, frameId, loaderId) &&
        frames.every((frame) => frame.url === s.original || frame.url === s.final)
      ) {
        this.posts.set(requestId, request.url)
        return
      }
    }
  }
  response(
    id: string,
    frame: string | undefined,
    loader: string,
    url: string,
    status: number,
    mime: string,
  ) {
    const entry = this.scripts.get(id)
    if (entry)
      entry.loaded =
        inDocument(entry, frame, loader) &&
        url === (entry.final ?? entry.original) &&
        status === 200 &&
        ['application/javascript', 'text/javascript'].includes(mime)
    // A response to a write must never count as an intercepted request.
    this.posts.delete(id)
  }
  failed(id: string, error: string) {
    const url = this.posts.get(id)
    this.posts.delete(id)
    if (url && blockedByTest(error)) this.confirmed.set(url, (this.confirmed.get(url) ?? 0) + 1)
  }
  count(url: string) {
    return this.confirmed.get(url) ?? 0
  }

  async observe(session: CDPSession) {
    session.on('Network.requestWillBeSent', (e) => this.requested(e))
    session.on('Network.responseReceived', (e) =>
      this.response(
        e.requestId,
        e.frameId,
        e.loaderId,
        e.response.url,
        e.response.status,
        e.response.mimeType,
      ),
    )
    session.on('Network.loadingFailed', (e) => this.failed(e.requestId, e.errorText))
    await session.send('Network.enable')
  }
}
export function blockedByTest(error?: string) {
  return error === 'net::ERR_BLOCKED_BY_CLIENT.Inspector' || error === 'net::ERR_BLOCKED_BY_CLIENT'
}
