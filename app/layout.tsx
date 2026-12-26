import { asset } from '@/lib/hosting'
import type { Metadata } from 'next'
import Link from 'next/link'
import { Logo, Navigation } from '@/components/Navigation'
import '@fontsource-variable/dm-sans/standard.css'
import '@fontsource-variable/source-serif-4/standard.css'
import '@fontsource-variable/source-serif-4/standard-italic.css'
import '@fontsource-variable/space-grotesk/index.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import './globals.css'
import './monochrome.css'
import './inside.css'
import './updates.css'

export const metadata: Metadata = {
  title: { default: 'PsychNet · Science Explorer', template: '%s · PsychNet' },
  description: 'Explore primary sources on psychedelic science, U.S. policy and civic participation.',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Navigation />
        <main id="main">{children}</main>
        <footer>
          <div className="wrap flex items-center justify-between flex-wrap gap-5">
            <Logo />
            <div className="flex flex-wrap items-center gap-5 text-sm">
              <Link href="/sources">Sources &amp; methods</Link>
              <Link href="/policy">U.S. policy</Link>
              <Link href="/civic">Civic action</Link>
              <a href="https://github.com/graytomas11-crypto/PsychNet">GitHub</a>
              <a href={asset('/third-party-notices.txt')}>Licenses</a>
            </div>
          </div>
        </footer>
      </body>
    </html>
  )
}
