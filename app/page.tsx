import Explorer from '@/components/Explorer'
import Ask from '@/components/Ask'
import { compounds } from '@/lib/content'
import { connection } from 'next/server'
import { pagesBase } from '@/lib/hosting'
export default async function Home() {
  if (!pagesBase) await connection()
  return (
    <>
      <Ask provider={Boolean(!pagesBase && process.env.LLM_BASE_URL && process.env.LLM_MODEL)} />
      <Explorer entries={compounds.map(({ slug, name, category }) => ({ slug, name, category }))} />
    </>
  )
}
