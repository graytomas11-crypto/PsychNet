import type { Representative } from './shared'

type Candidate = {
  id: string
  chamber: string
  seat: string
  slug?: string
}

// Parse only the plain scalar fields in each individual Open States role.
// A person's previous roles can have a different jurisdiction or district.
function matches(record: string, state: string, candidate: Candidate) {
  if (!record.startsWith(`id: ${candidate.id}\n`)) return false
  const today = new Date().toISOString().slice(0, 10)
  const region = state === 'DC' ? 'district:dc' : 'state:' + state.toLowerCase()
  const jurisdiction = 'ocd-jurisdiction/country:us/' + region + '/government'
  const roles = record.split('\nroles:\n')[1]?.split(/\n(?=[a-z_]+:)/)[0]
  return roles?.split(/^- /m).some((role) => {
    const fields = new Map<string, string>()
    for (const line of role.split('\n')) {
      const parts = line.trim().match(/^([a-z_]+): (.+)$/)
      if (parts) fields.set(parts[1], parts[2].replace(/^(['"])(.+)\1$/, '$2'))
    }
    const date = (value: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().slice(0, 10) === value
    const from = fields.get('start_date')
    const until = fields.get('end_date')
    return (
      fields.get('jurisdiction') === jurisdiction &&
      fields.get('type') === candidate.chamber &&
      fields.get('district') === candidate.seat &&
      (!from || (date(from) && from <= today)) &&
      (!until || (date(until) && until > today))
    )
  })
}

export async function checkRole(
  state: string,
  candidate: Candidate,
  office: Representative,
  asOf?: string,
): Promise<Representative | undefined> {
  // Server lookups use today's Open States roster directly.
  if (!asOf) return office
  // Never substitute a snapshot for an explicit departure or changed role.
  const recentSnapshot = Date.now() - Date.parse(asOf) <= 30 * 86400000 ? office : undefined
  if (!candidate.slug || !/^[\w-]+$/.test(candidate.slug)) return recentSnapshot
  const path = `data/${state.toLowerCase()}/legislature/${candidate.slug}-${candidate.id.slice(-36)}.yml`
  try {
    const res = await fetch('https://raw.githubusercontent.com/openstates/people/main/' + path, {
      signal: AbortSignal.timeout(3500),
      redirect: 'error',
    })
    if (res.status === 404 || res.status === 410) return
    if (!res.ok) return recentSnapshot
    const record = (await res.text()).replace(/\r/g, '')
    if (record.length > 64000 || !matches(record, state, candidate)) return
    return {
      ...office,
      sourceName: 'Open States',
      sourceUrl: 'https://github.com/openstates/people/blob/main/' + path,
    }
  } catch {
    return recentSnapshot
  }
}
