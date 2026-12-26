import { pagesBase } from './hosting'

const handlers = {
  '/api/ask': () => import('@/app/api/ask/route'),
  '/api/bills': () => import('@/app/api/bills/route'),
  '/api/representatives': () => import('@/app/api/representatives/route'),
  '/api/draft': () => import('@/app/api/draft/route'),
}

// In the static edition the Request is just an in-memory input to the
// existing, validated handler. No question, ZIP, bill or draft leaves the tab.
export async function submitRequest(path: keyof typeof handlers, init: RequestInit) {
  if (!pagesBase) return fetch(path, init)
  const { POST } = await handlers[path]()
  return POST(new Request(new URL(pagesBase + path, window.location.origin), init))
}
