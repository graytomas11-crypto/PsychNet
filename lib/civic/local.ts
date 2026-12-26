// Open States people (CC0), tree 615029a3a9d81aeaea3a81b8f62e5e86956daef3.
// To refresh local-mayors.json, index data/*/municipalities/*.yml by
// state:place for mayor roles whose end date has not passed. Values are
// filename stems only. Always verify the live role before displaying it.
import index from '../../data/local-mayors.json'
import { fips } from './live'
import { officeText, type Representative } from './shared'
import { stateForZip } from './zip'

const places =
  'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/4/query'

async function read(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(4500), redirect: 'error' })
  if (!res.ok || Number(res.headers.get('content-length')) > 32000) return ''
  const text = await res.text()
  return text.length <= 32000 ? text.replace(/\r/g, '') : ''
}

// Read only the simple scalars in an Open States municipality record.
// Keep dates and jurisdiction within the same role even for former legislators.
function currentMayor(record: string, jurisdiction: string) {
  const today = new Date().toISOString().slice(0, 10)
  const roles = record.split('\nroles:\n')[1]?.split(/\n(?=[a-z_]+:)/)[0]
  return roles?.split(/^ *- /m).some((role) => {
    const lines = role.split('\n').map((s) => s.trim())
    if (!lines.includes('type: mayor') || !lines.includes('jurisdiction: ' + jurisdiction)) return false
    // Some terms specify only a month. Skip the uncertain handover month.
    return ['start_date', 'end_date'].every((key) => {
      const line = lines.find((s) => s.startsWith(key + ':'))
      if (!line) return key === 'start_date'
      const value = line.match(/_date: ['"]?(\d{4}-\d{2}(?:-\d{2})?)['"]?$/)?.[1]
      if (!value || !Number.isFinite(Date.parse(value))) return false
      if (new Date(value).toISOString().slice(0, value.length) !== value) return false
      const now = today.slice(0, value.length)
      if (key === 'end_date') return value > now
      return value.length === 7 ? value < now : value <= now
    })
  })
}

function profile(record: string) {
  for (const [, link] of record.matchAll(/^ *- url: (https:\/\/\S+)$/gm)) {
    if (/^https:\/\/(?:[a-z0-9-]+\.)+gov(?:\/|$)/i.test(link)) return link
  }
}

export async function localOfficials(
  zip: string,
  state: string,
  city: string,
  lat: number,
  lng: number,
): Promise<Representative[]> {
  if (stateForZip(zip) !== state || !officeText(city) || state === 'DC') return []
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180)
    return []
  const municipality =
    state === 'NY' && /^(Brooklyn|Bronx|Queens|Staten Island|Manhattan)$/.test(city) ? 'New York' : city
  const slug = municipality.toLowerCase().replace(/[ .’'-]+/g, '_')
  const region = state.toLowerCase()
  const file = (index as Record<string, string>)[region + ':' + slug]
  if (!file) return []

  // A postal city can include unincorporated areas. Verify one incorporated
  // place and its state at the ZIP point. Never infer wards or council seats.
  const query = new URLSearchParams({
    f: 'json',
    geometry: lng + ',' + lat,
    geometryType: 'esriGeometryPoint',
    inSR: '4326',
    returnGeometry: 'false',
    outFields: 'BASENAME,STATE',
  })
  const path = 'data/' + region + '/municipalities/' + file + '.yml'
  try {
    const [geo, record] = await Promise.all([
      read(places + '?' + query),
      read('https://raw.githubusercontent.com/openstates/people/main/' + path),
    ])
    const { features } = JSON.parse(geo)
    if (!Array.isArray(features) || features.length !== 1) return []
    const attrs = features[0]?.attributes
    if (attrs?.BASENAME !== municipality || fips[Number(attrs?.STATE)] !== state) return []
    const id = 'ocd-person/' + file.slice(-36)
    const jurisdiction = 'ocd-jurisdiction/country:us/state:' + region + '/place:' + slug + '/government'
    if (!record.startsWith('id: ' + id + '\n') || !currentMayor(record, jurisdiction)) return []
    const name = record.match(/^name: (.+)$/m)?.[1]
    if (!officeText(name) || !officeText('Mayor ' + name)) return []
    const officialPages: Record<string, string> = {
      'co:denver': 'https://www.denvergov.org/Government/Elected-Officials/Mayor',
      'ny:new_york': 'https://www.nyc.gov/mayors-office',
      'pa:philadelphia': 'https://www.phila.gov/departments/mayor/',
    }
    return [
      {
        id,
        level: 'Local',
        name: 'Mayor ' + name,
        district: municipality + ', ' + state + ' (citywide)',
        phone: record.match(/^ +voice: ([+() .\d-]{7,24})$/m)?.[1],
        profileUrl: officialPages[region + ':' + slug] ?? profile(record),
        source: 'local',
        sourceName: 'Open States · Municipalities',
        sourceUrl: 'https://github.com/openstates/people/blob/main/' + path,
      },
    ]
  } catch {
    return []
  }
}
