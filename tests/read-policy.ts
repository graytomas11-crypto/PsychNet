import type { Frame, Request } from '@playwright/test'
import { dailyURL } from '../lib/updates'
import { isEndpoint, project, site } from './host-protection'

export function isDirectory(target: URL) {
  if (target.protocol !== 'https:') return false
  const path = target.hostname + target.pathname
  return (
    path === 'unitedstates.github.io/congress-legislators/legislators-current.csv' ||
    path === 'tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Legislative/MapServer/identify' ||
    path ===
      'tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/4/query' ||
    /^raw\.githubusercontent\.com\/openstates\/people\/main\/data\/[a-z]{2}\/(municipalities|legislature)\/[\w-]+\.yml$/.test(
      path,
    )
  )
}

const privateText = /Test Person|Our town|disclose personal|depression|ketamine/i
function privateQuery(search: string) {
  try {
    return privateText.test(decodeURIComponent(search.replaceAll('+', ' ')))
  } catch {
    return true
  }
}

function possibleHostRequest(request: Request, main: Frame) {
  if (
    request.method() !== 'POST' ||
    !isEndpoint(request.url()) ||
    request.resourceType() !== 'xhr' ||
    request.isNavigationRequest() ||
    request.redirectedFrom() ||
    request.serviceWorker()
  )
    return false
  const frame = request.frame()
  const headers = request.headers()
  const body = request.postDataBuffer()
  return (
    frame.parentFrame() === main &&
    frame.url() === 'about:blank' &&
    main.url().startsWith(project) &&
    headers.origin === site &&
    !headers.authorization &&
    headers['content-type']?.toLowerCase() === 'text/plain;charset=utf-8' &&
    !!body?.length &&
    body.length <= 65536 &&
    !privateQuery(body.toString('utf8'))
  )
}

// Only 'read' may continue. 'challenge' still requires an observed script,
// matching browser initiator and a confirmed network block.
export function classify(
  request: Request,
  main: Frame,
  baseURL: string,
  live: boolean,
): 'read' | 'challenge' | 'deny' {
  const target = new URL(request.url())
  const origin = new URL(baseURL).origin
  if (target.username || target.password || privateQuery(target.search)) return 'deny'
  if (target.origin !== origin && !(live && (isDirectory(target) || target.href === dailyURL)))
    return 'deny'
  if (['GET', 'HEAD'].includes(request.method())) return 'read'
  if (live && baseURL === project && possibleHostRequest(request, main)) return 'challenge'
  return 'deny'
}
