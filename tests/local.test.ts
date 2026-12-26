import { strict as assert } from 'node:assert'
import { test, type TestContext } from 'node:test'
import index from '../data/local-mayors.json'
import { localOfficials } from '../lib/civic/local'

const file = index['or:portland']
const person = `id: ocd-person/${file.slice(-36)}
name: Pat Example
roles:
- end_date: '2000-01-01'
  type: lower
  jurisdiction: ocd-jurisdiction/country:us/state:or/government
- start_date: 2020-01-01
  end_date: "2090-12-31"
  type: mayor
  jurisdiction: ocd-jurisdiction/country:us/state:or/place:portland/government
offices:
- classification: primary
  voice: 503-555-0100
sources:
- url: https://www.portland.gov.example.com/
- url: https://www.portland.gov/mayor
`
const lookup = () => localOfficials('97201', 'OR', 'Portland', 45.5078, -122.6897)
const portland = { attributes: { BASENAME: 'Portland', STATE: '41' } }

function feeds(t: TestContext) {
  const data = { features: [portland], person, requests: [] as URL[] }
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    const url = new URL(input)
    data.requests.push(url)
    if (url.hostname === 'tigerweb.geo.census.gov') return Response.json({ features: data.features })
    if (
      url.href ===
      'https://raw.githubusercontent.com/openstates/people/main/data/or/municipalities/' + file + '.yml'
    )
      return new Response(data.person)
    throw new Error('Unexpected URL')
  })
  return data
}

test('municipal records match the current mayor role and a single incorporated place', async (t) => {
  const data = feeds(t)
  const [mayor] = await lookup()
  assert.equal(mayor.name, 'Mayor Pat Example')
  assert.equal(mayor.district, 'Portland, OR (citywide)')
  assert.equal(mayor.level, 'Local')
  assert.equal(mayor.source, 'local')
  assert.equal(mayor.profileUrl, 'https://www.portland.gov/mayor')
  assert.equal(mayor.phone, '503-555-0100')
  assert.ok(mayor.sourceUrl?.endsWith(file + '.yml'))
  assert.equal(data.requests.length, 2)
  assert.ok(data.requests.every((u) => !u.href.includes('97201')))
  assert.equal(data.requests[0].searchParams.get('geometry'), '-122.6897,45.5078')
})

test('municipal records also support indented roles and conservative month-only terms', async (t) => {
  const data = feeds(t)
  data.person = person
    .replace('2020-01-01', '2020-01')
    .replace('2090-12-31', '2090-12')
    .replace(/^- /gm, '  - ')
    .replace(/^  (type|jurisdiction|end_date):/gm, '    $1:')
  assert.equal((await lookup())[0]?.name, 'Mayor Pat Example')
  data.person = data.person.replace('2090-12', new Date().toISOString().slice(0, 7))
  assert.deepEqual(await lookup(), [])
})

test('no local office is inferred from postal city alone or conflicting geography', async (t) => {
  const data = feeds(t)
  for (const features of [
    [],
    [portland, portland],
    [{ attributes: { BASENAME: 'Portland', STATE: '23' } }],
    [{ attributes: { BASENAME: 'Beaverton', STATE: '41' } }],
  ]) {
    data.features = features
    assert.deepEqual(await lookup(), [])
  }
})

test('municipal lookup rejects expired, future, incomplete and unrelated roles', async (t) => {
  const data = feeds(t)
  for (const record of [
    person.replace('2090-12-31', '2021-12-31'),
    person.replace('2020-01-01', '2088-01-01'),
    person.replace('2090-12-31', '2090-02-31'),
    person.replace('2090-12-31', ''),
    person.replace('type: mayor', 'type: councilmember'),
    person.replace('portland/government', 'salem/government'),
    person.replace('ocd-person/', 'ocd-person/other-'),
    person.replace('Pat Example', '<a>'),
  ]) {
    data.person = record
    assert.deepEqual(await lookup(), [])
  }
})

test('invalid ZIP/state and unsupported cities skip remote lookup, and outages return no local office', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('offline')
  })
  assert.deepEqual(await localOfficials('97201', 'ME', 'Portland', 45.5, -122.7), [])
  assert.deepEqual(await localOfficials('97201', 'OR', 'Not A City', 45.5, -122.7), [])
  assert.equal(fetch.mock.callCount(), 0)
  assert.deepEqual(await lookup(), [])
})
