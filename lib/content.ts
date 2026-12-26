import type { Compound, Study, Policy, Bill, Profile } from './types'
import compoundsJson from '@/data/compounds.json'
import studiesJson from '@/data/studies.json'
import policiesJson from '@/data/policies.json'
import billsJson from '@/data/bills.json'
export const compounds: Compound[] = compoundsJson
export const studies: Study[] = studiesJson
export const policies: Policy[] = policiesJson
export const bills: Bill[] = billsJson
export function profileSources(p: Profile) {
  const ids = [
    ...new Set([...p.summarySources, ...p.sections.flatMap((s) => s.claims.flatMap((c) => c.sources))]),
  ]
  return ids
    .map((id) => studies.find((s) => s.id === id)!)
    .map(({ id, title, url }) => ({ id, title, url }))
}
