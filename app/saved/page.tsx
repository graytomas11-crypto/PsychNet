import Explorer from '@/components/Explorer'
import { compounds } from '@/lib/content'
export const metadata = { title: 'Saved compounds' }
export default function Saved() {
  return (
    <>
      <h1 className="sr-only">Saved</h1>
      <Explorer
        savedOnly
        entries={compounds.map(({ slug, name, category }) => ({ slug, name, category }))}
      />
    </>
  )
}
