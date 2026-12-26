import { Updates } from '@/components/Updates'
export const metadata = { title: 'Research, laws and legislation' }
export default function Page() {
  return (
    <div className="wrap inside watch-page">
      <div className="kicker">
        <span />
        Daily updates
      </div>
      <h1>Research &amp; policy</h1>
      <p className="lead">
        Follow new papers, check state statutes and track bills from introduction through enactment. Open
        the source for the full record.
      </p>
      <Updates />
    </div>
  )
}
