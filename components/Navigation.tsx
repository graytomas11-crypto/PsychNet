'use client'
import { asset } from '@/lib/hosting'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Bookmark, BookOpen, FlaskConical, Activity, Landmark, Map, ShieldCheck } from 'lucide-react'
import { useSaves } from './Saves'
import Image from 'next/image'

const navigation = [
  { label: 'Science Explorer', short: 'Science', href: '/', Icon: FlaskConical },
  { label: 'Policy Tracker', short: 'Policy', href: '/policy', Icon: Map },
  { label: 'Updates', short: 'Updates', href: '/updates', Icon: Activity },
  { label: 'Civic Action', short: 'Civic', href: '/civic', Icon: Landmark },
  { label: 'Sources', short: 'Sources', href: '/sources', Icon: BookOpen },
]
export function Logo() {
  return (
    <Link className="logo" href="/">
      <Image src={asset('/mark.svg')} width={39} height={39} alt="" />
      PsychNet
    </Link>
  )
}
export function Navigation() {
  const pathname = usePathname().replace(/\/$/, '') || '/'
  const saved = useSaves()
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <div className="notice">
        <ShieldCheck size={15} aria-hidden />
        <span>
          PsychNet provides educational and civic information only — not medical or legal advice.
        </span>
      </div>
      <header>
        <div className="wrap masthead">
          <Logo />
          <nav aria-label="Main">
            {navigation.map(({ label, short, href, Icon }) => {
              const current =
                pathname === href ||
                (href === '/' ? pathname.startsWith('/compounds/') : pathname.startsWith(href + '/'))
              return (
                <Link key={href} href={href} aria-current={current ? 'page' : undefined}>
                  <Icon size={17} />
                  <span>{label}</span>
                  <span>{short}</span>
                </Link>
              )
            })}
          </nav>
          <Link
            className="saved-nav"
            aria-current={pathname === '/saved' ? 'page' : undefined}
            href="/saved"
          >
            <Bookmark size={17} />
            Saved{saved.length > 0 && <span>{saved.length}</span>}
          </Link>
        </div>
      </header>
    </>
  )
}
