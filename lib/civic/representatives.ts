import { livePages } from '../hosting'
import places from '../../data/zip-places.json'
import { levels, officeText, validEmail, type Level, type Lookup, type Representative } from './shared'
import { stateForZip } from './zip'

function example(level: Level, state: string, city: string): Representative {
  const details = {
    Local: ['Councilmember Alex Brook', `${city} Ward 2`, 'Community Health'],
    State: ['Senator Jules Linden', `${state} Senate District 12`, 'Health and Human Services'],
    Federal: ['Representative Taylor Rowan', `${state} District 1`, 'Veterans’ Affairs'],
  }
  const [name, district, committee] = details[level]
  return { id: `sample-${level}`, source: 'sample', level, name, district, committee }
}

// https://v3.openstates.org/docs — /people.geo returns state and federal
// legislators, never mayors. A ZIP point can lie outside a user's district.
type Person = {
  id?: string
  name?: string
  email?: string
  openstates_url?: string
  jurisdiction?: { classification?: string; id?: string }
  current_role?: { title?: string; district?: number | string; division_id?: string }
  offices?: { voice?: string }[]
}
type Committee = { name?: string; memberships?: { person?: { id?: string } }[] }
async function openStates<T>(path: string, params: Record<string, string>, key: string): Promise<T[]> {
  const url = new URL(path, 'https://v3.openstates.org')
  url.search = new URLSearchParams(params).toString()
  const response = await fetch(url, {
    headers: { 'X-API-KEY': key, Accept: 'application/json' },
    signal: AbortSignal.timeout(4500),
    cache: 'no-store',
    redirect: 'error',
  })
  if (!response.ok) return []
  const body = await response.json()
  return Array.isArray(body?.results) ? body.results : []
}

async function legislators(lat: number, lng: number, state: string, key: string) {
  const people = await openStates<Person>(
    '/people.geo',
    {
      lat: String(lat),
      lng: String(lng),
      include: 'offices',
    },
    key,
  )
  const matches: Representative[] = []
  for (const person of people) {
    const role = person?.current_role
    const kind = person?.jurisdiction?.classification
    if (
      !person?.id ||
      !officeText(person.name) ||
      !officeText(role?.title) ||
      (kind !== 'state' && kind !== 'country')
    )
      continue
    const division = (role.division_id || person.jurisdiction?.id)?.match(/\/state:([a-z]{2})\b/i)
    if (division && division[1].toUpperCase() !== state) continue
    const district = String(role.district ?? '').trim()
    const label = district && district.toUpperCase() !== state ? `${state} District ${district}` : state
    const name = `${role.title} ${person.name}`
    if (!officeText(name) || !officeText(label)) continue
    const phone = person.offices?.find((o) => o?.voice && /^[+() .\d-]{7,24}$/.test(o.voice))?.voice
    matches.push({
      id: person.id,
      level: kind === 'country' ? 'Federal' : 'State',
      name,
      district: label,
      source: 'openstates',
      phone,
      email: validEmail(person.email) ? person.email : undefined,
      profileUrl:
        typeof person.openstates_url === 'string' &&
        /^https:\/\/(?:openstates\.org|open\.pluralpolicy\.com)\//.test(person.openstates_url)
          ? person.openstates_url
          : undefined,
    })
  }
  // Committee availability is experimental. Only use an explicit person ID
  // match and a relevant committee name. Failure leaves the field absent.
  if (matches.some((person) => person.level === 'State')) {
    const committees = await openStates<Committee>(
      '/committees',
      {
        jurisdiction: `ocd-jurisdiction/country:us/state:${state.toLowerCase()}/government`,
        include: 'memberships',
        per_page: '100',
      },
      key,
    ).catch(() => [])
    for (const person of matches) {
      person.committee = committees.find(
        (c) =>
          officeText(c?.name) &&
          /health|veteran|aging|human services|public safety/i.test(c.name) &&
          Array.isArray(c.memberships) &&
          c.memberships.some((m) => m?.person?.id === person.id),
      )?.name
    }
  }
  return matches
}

export async function lookupRepresentatives(zip: string): Promise<Lookup | null> {
  const state = stateForZip(zip)
  if (!state) return null
  const block = (places as Record<string, (string | number)[][]>)[zip.slice(0, 3)]
  const row = block?.find(([suffix]) => suffix === zip.slice(3))
  if (!row) return null
  const [, city, lat, lng] = row
  if (livePages) {
    const [{ liveOfficials }, { localOfficials }] = await Promise.all([
      import('./live'),
      import('./local'),
    ])
    const args = [zip, state, String(city), +lat, +lng] as const
    const [legislators, municipal] = await Promise.all([
      liveOfficials(...args).catch(() => []),
      localOfficials(...args).catch(() => []),
    ])
    return { state, city: String(city), people: [...legislators, ...municipal] }
  }
  const key =
    typeof window === 'undefined' && !process.env.NEXT_PUBLIC_PAGES_BASE
      ? process.env.OPENSTATES_API_KEY?.trim()
      : undefined
  const people = key ? await legislators(+lat, +lng, state, key).catch(() => []) : []
  for (const level of levels) {
    if (!people.some((person) => person.level === level))
      people.push(example(level, state, String(city)))
  }
  return { state, city: String(city), people }
}
