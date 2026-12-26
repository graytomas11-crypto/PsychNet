import { livePages, pagesBase } from './hosting'

const handlers = {
  '/api/ask': () => import('@/app/api/ask/route'),
  '/api/bills': () => import('@/app/api/bills/route'),
  '/api/representatives': () => import('@/app/api/representatives/route'),
  '/api/draft': () => import('@/app/api/draft/route'),
}

// In the static edition the Request is just an in-memory input to the
// existing, validated handler. Live lookup shares the ZIP area with public directories.
export async function submitRequest(path: keyof typeof handlers, init: RequestInit, localNote?: string) {
  if (!pagesBase) return fetch(path, init)
  // A constituent note stays out of Request bodies, URLs and server endpoints.
  if (livePages && path === '/api/draft') {
    const { prepare } = await import('@/app/api/draft/browser')
    return prepare(new Request(new URL(pagesBase + path, window.location.origin), init), localNote)
  }
  const { POST } = await handlers[path]()
  return POST(new Request(new URL(pagesBase + path, window.location.origin), init))
}
