import Civic from '@/components/Civic'
export const metadata = { title: 'Civic Action' }
export default function CivicPage() {
  return (
    <div className="wrap inside">
      <div className="kicker">
        <span />
        Civic Action
      </div>
      <h1>Contact your representatives</h1>
      <p className="lead">Find an office, choose an issue and write a message in your own words.</p>
      <Civic />
    </div>
  )
}
