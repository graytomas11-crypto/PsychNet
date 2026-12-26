import type { NextConfig } from 'next'
const config: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
          },
        ],
      },
    ]
  },
}
const basePath = process.env.NEXT_PUBLIC_PAGES_BASE
const pages: NextConfig = {
  basePath,
  output: 'export',
  trailingSlash: true,
  // The public pages are TSX. API route.ts files stay in the Node edition.
  pageExtensions: ['tsx'],
  images: { unoptimized: true },
}
export default basePath ? pages : config
