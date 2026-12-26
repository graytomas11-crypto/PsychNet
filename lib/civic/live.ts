import { checkRole } from './live-roles'
import { asset } from '../hosting'
import { officeText, validEmail, type Representative } from './shared'

// A ZIP point may be in a different district from the user's address. Only
// join results in the ZIP's state and never choose between overlapping seats.
export const fips = (
  '-- AL AK -- AZ AR CA -- CO CT DE DC FL GA -- HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO ' +
  'MT NE NV NH NJ NM NY NC ND OH OK OR PA -- RI SC SD TN TX UT VT VA -- WA WV WI WY'
).split(' ')
const census = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Legislative/MapServer'
const congress = 'https://unitedstates.github.io/congress-legislators/legislators-current.csv'

async function read(url: string) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5500), redirect: 'error' })
    if (!res.ok || Number(res.headers.get('content-length')) > 2_000_000) return ''
    const text = await res.text()
    return text.length <= 2_000_000 ? text : ''
  } catch {
    // A single provider outage should not hide matches from other providers.
    return ''
  }
}

type District = {
  layerName: string
  value: string
  attributes: { STATE: string; NAME: string }
}

type Areas = Partial<Record<'house' | 'upper' | 'lower', District>>

async function districts(lat: number, lng: number, state: string): Promise<Areas> {
  // TIGERweb sometimes publishes the next Congress before it takes office.
  // Query the current and recent ACS layers, selecting by vintage, not index.
  const query = new URLSearchParams({
    f: 'json',
    geometry: `${lng},${lat}`,
    geometryType: 'esriGeometryPoint',
    sr: '4326',
    tolerance: '0',
    returnGeometry: 'false',
    mapExtent: [lng - 0.01, lat - 0.01, lng + 0.01, lat + 0.01].join(','),
    imageDisplay: '400,400,96',
    layers: 'all:0,1,2,4,5,6,8,9,10',
  })
  const { results } = JSON.parse(await read(`${census}/identify?${query}`))
  if (!Array.isArray(results)) return {}
  const now = Date.now()
  const year = new Date(now).getUTCFullYear()
  // Congressional terms begin January 3 at noon Eastern in odd years.
  const term = year - (year % 2 === 0 ? 1 : now < Date.UTC(year, 0, 3, 17) ? 2 : 0)
  const session = (term - 1787) / 2
  const stateLayers = `${term - 1} State Legislative Districts - `
  function unique(layer: string) {
    const found = new Map<string, District>()
    for (const row of results) {
      if (
        row?.layerName === layer &&
        row.attributes?.STATE === String(fips.indexOf(state)).padStart(2, '0') &&
        officeText(row.value) &&
        officeText(row.attributes.NAME)
      )
        found.set(row.value, row)
    }
    return found.size === 1 ? found.values().next().value : undefined
  }
  const suffix = [11, 12, 13].includes(session % 100)
    ? 'th'
    : (['th', 'st', 'nd', 'rd'][session % 10] ?? 'th')
  return {
    house: unique(`${session}${suffix} Congressional Districts`),
    upper: unique(stateLayers + 'Upper'),
    lower: unique(stateLayers + 'Lower'),
  }
}

// The two public CSV files have quoted commas, escaped quotes and embedded
// newlines. Use a sticky field matcher to make a single pass over each file.
function* rows(text: string, state?: string) {
  const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/y
  let columns: string[] = []
  let stateColumn = -1
  let cells: string[] = []
  while (field.lastIndex < text.length) {
    const match = field.exec(text)
    if (!match) return
    cells.push((match[2] ?? match[1].replace(/""/g, '"')).trim())
    if (match[3] === ',') continue
    if (!columns.length) {
      columns = cells
      stateColumn = columns.indexOf('state')
    } else if (cells.length === columns.length && (!state || cells[stateColumn] === state)) {
      const row: Record<string, string> = Object.create(null)
      for (let i = 0; i < columns.length; i++) row[columns[i]] = cells[i]
      yield row
    }
    cells = []
  }
}

const phone = (value?: string) => (value && /^[+() .\d-]{7,24}$/.test(value) ? value : undefined)
function profile(links?: string) {
  for (const link of links?.split(';') ?? []) {
    try {
      const url = new URL(link)
      if (
        url.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        !url.port &&
        /(?:\.gov|\.state\.[a-z]{2}\.us)$/.test(url.hostname)
      )
        return url.href
    } catch {
      // Some rosters include non-URL text alongside the official profile.
    }
  }
}

export const stateCsv = (state: string) =>
  `https://data.openstates.org/people/current/${state.toLowerCase()}.csv`

// Open States permits bulk downloads, but its CSV server does not allow
// cross-origin browser reads. Export only legislative office information.
export function stateOffices(csv: string) {
  const offices = []
  for (const r of rows(csv)) {
    if (!officeText(r?.name) || !/^ocd-person\/[\da-f-]{36}$/i.test(r.id)) continue
    if (
      !['upper', 'lower', 'legislature'].includes(r.current_chamber) ||
      !officeText(r.current_district)
    )
      continue
    offices.push({
      id: r.id,
      name: r.name,
      chamber: r.current_chamber,
      seat: r.current_district,
      phone: phone(r.capitol_voice),
      email:
        validEmail(r.email) && /(?:\.gov|\.state\.[a-z]{2}\.us)$/i.test(r.email) ? r.email : undefined,
      profileUrl: profile(r.links),
    })
  }
  removeSharedContacts(offices)
  return offices
}

// Some public feeds assign one profile page, mailbox or main switchboard
// to several officeholders. Omit ambiguous contacts and retain the source.
export function removeSharedContacts(offices: Pick<Representative, 'profileUrl' | 'email' | 'phone'>[]) {
  for (const key of ['profileUrl', 'email', 'phone'] as const) {
    const normalize = (s: string) =>
      key === 'phone'
        ? s.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '')
        : s.toLowerCase().replace(/\/$/, '')
    const seen = new Set<string>()
    const duplicates = new Set<string>()
    for (const person of offices) {
      const value = person[key]
      if (!value) continue
      const id = normalize(value)
      if (seen.has(id)) duplicates.add(id)
      seen.add(id)
    }
    for (const person of offices) {
      const value = person[key]
      if (value && duplicates.has(normalize(value))) delete person[key]
    }
  }
}

type Roster = {
  state: string
  asOf?: string
  offices: ReturnType<typeof stateOffices>
}

async function roster(state: string): Promise<Roster> {
  if (typeof window === 'undefined') return { state, offices: stateOffices(await read(stateCsv(state))) }
  const data = JSON.parse(await read(asset(`/officials/${state}.json`)))
  if (data?.state !== state || !Array.isArray(data.offices) || !/^\d{4}-\d{2}-\d{2}$/.test(data.asOf))
    throw new Error('Invalid state roster')
  return data
}

function lowerTitle(state: string) {
  if (['MD', 'VA', 'WV'].includes(state)) return 'Delegate'
  if (['CA', 'NJ', 'NV', 'NY', 'WI'].includes(state)) return 'Assemblymember'
  return 'Representative'
}

export async function liveOfficials(
  zip: string,
  state: string,
  _city: string,
  lat: number,
  lng: number,
): Promise<Representative[]> {
  if (!/^\d{5}$/.test(zip) || !/^[A-Z]{2}$/.test(state) || !fips.includes(state)) return []
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180)
    return []
  const [areas, federal, regional] = await Promise.all([
    districts(lat, lng, state).catch((): Areas => ({})),
    read(congress),
    roster(state).catch((): Roster => ({ state, offices: [] })),
  ])
  const people: Representative[] = []
  for (const r of rows(federal, state)) {
    if (!officeText(r.full_name) || !/^[A-Z]\d{6}$/.test(r.bioguide_id)) continue
    const senator = r.type === 'sen'
    const atLarge = r.district === '0'
    if (
      !senator &&
      (r.type !== 'rep' || (!atLarge && (!areas.house || r.district !== areas.house.value)))
    )
      continue
    const title = senator ? 'Senator' : state === 'DC' ? 'Delegate' : 'Representative'
    const district = senator
      ? state
      : atLarge
        ? `${state} at large`
        : `${state} ${areas.house?.attributes.NAME}`
    const name = `${title} ${r.full_name}`
    if (!officeText(name) || !officeText(district)) continue
    people.push({
      id: r.bioguide_id,
      level: 'Federal',
      name,
      district,
      phone: phone(r.phone),
      profileUrl: profile(r.url),
      source: 'congress',
      sourceName: 'Congress Legislators',
      sourceUrl: 'https://github.com/unitedstates/congress-legislators',
    })
  }
  const checks: Promise<Representative | undefined>[] = []
  for (const r of regional.offices) {
    if (!officeText(r?.name) || !/^ocd-person\/[\da-f-]{36}$/i.test(r.id)) continue
    const upper = r.chamber === 'upper' || r.chamber === 'legislature'
    if (!upper && r.chamber !== 'lower') continue
    const area = upper ? areas.upper : areas.lower
    const dc = state === 'DC'
    const atLarge = dc && r.seat === 'At-Large'
    if (!atLarge && (!area || r.seat !== (dc ? area.attributes.NAME : area.value))) continue
    const title = dc ? 'Councilmember' : upper ? 'Senator' : lowerTitle(state)
    const name = `${title} ${r.name}`
    const district = atLarge ? 'DC at large' : `${state} ${area?.attributes.NAME}`
    if (!officeText(name) || !officeText(district)) continue
    checks.push(
      checkRole(
        state,
        r,
        {
          id: r.id,
          level: dc ? 'Local' : 'State',
          name,
          district,
          phone: phone(r.phone),
          email: validEmail(r.email) ? r.email : undefined,
          profileUrl: profile(r.profileUrl),
          source: dc ? 'local' : 'state',
          sourceName: regional.asOf ? `Open States snapshot · ${regional.asOf}` : 'Open States',
          sourceUrl: 'https://open.pluralpolicy.com/data/legislator-csv/',
        },
        regional.asOf,
      ),
    )
  }
  for (const verified of await Promise.all(checks)) if (verified) people.push(verified)
  return people
}
