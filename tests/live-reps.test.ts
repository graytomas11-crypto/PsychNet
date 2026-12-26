import { strict as assert } from 'node:assert'
import { test, type TestContext } from 'node:test'
import { liveOfficials, removeSharedContacts } from '../lib/civic/live'

const federal =
  [
    'full_name,type,state,district,bioguide_id,url,phone',
    'Alex Example,sen,OR,,E000001,https://example.senate.gov,202-555-0101',
    '"J. Example, Jr.",rep,OR,1,E000002,https://example.house.gov,202-555-0102',
    'Other District,rep,OR,2,E000003,,',
    'Other State,sen,WA,,E000004,,',
  ].join('\r\n') + '\r\n'

const regional =
  [
    'id,name,current_district,current_chamber,links,email,capitol_voice,district_voice,biography',
    'ocd-person/11111111-1111-1111-1111-111111111111,Pat Example,14,upper,https://example.org;https://www.oregonlegislature.gov/example,pat@example.gov,503-555-0100,,"Example, with ""quotes""\nand newlines"',
    'ocd-person/22222222-2222-2222-2222-222222222222,Sam Example,28,lower,https://house.gov.example.org,malformed@example.org?bcc=x,invalid,503-555-0101,',
    'ocd-person/33333333-3333-3333-3333-333333333333,Other Chamber,14,lower,,,,,',
    'ocd-person/44444444-4444-4444-4444-444444444444,Second Member,28,lower,javascript:alert(1),,,,',
  ].join('\n') + '\n'

const district = (layerName: string, value: string, NAME: string, STATE = '41') => ({
  layerName,
  value,
  attributes: { STATE, NAME },
})
const house = '119th Congressional Districts'
const upper = '2024 State Legislative Districts - Upper'
const lower = '2024 State Legislative Districts - Lower'
const results = [
  district(house, '1', 'Congressional District 1'),
  district('120th Congressional Districts', '2', 'Congressional District 2'),
  district(upper, '14', 'State Senate District 14'),
  district(lower, '28', 'State House District 28'),
]
const lookup = () => liveOfficials('97201', 'OR', 'Portland', 45.5078, -122.6897)

function feeds(t: TestContext, areas = results, us = federal, state = regional) {
  const now = t.mock.method(Date, 'now', () => Date.UTC(2026, 11, 15))
  const requests: URL[] = []
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    const url = new URL(input)
    requests.push(url)
    if (url.hostname === 'tigerweb.geo.census.gov') return Response.json({ results: areas })
    if (url.hostname === 'unitedstates.github.io') return new Response(us)
    if (url.href === 'https://data.openstates.org/people/current/or.csv') return new Response(state)
    return new Response(null, { status: 404 })
  })
  return { requests, now }
}

test('ZIP coordinates select the serving Congress and matching state chambers, including multiple members', async (t) => {
  const { requests, now } = feeds(t)
  const people = await lookup()
  assert.deepEqual(
    people.map((p) => p.name),
    [
      'Senator Alex Example',
      'Representative J. Example, Jr.',
      'Senator Pat Example',
      'Representative Sam Example',
      'Representative Second Member',
    ],
  )
  assert.equal(people[1].district, 'OR Congressional District 1')
  assert.equal(people[2].district, 'OR State Senate District 14')
  assert.equal(people[2].email, 'pat@example.gov')
  assert.equal(people[2].profileUrl, 'https://www.oregonlegislature.gov/example')
  assert.equal(people[3].email, undefined)
  assert.equal(people[3].phone, undefined)
  assert.equal(people[3].profileUrl, undefined)
  assert.equal(people[4].profileUrl, undefined)
  assert.ok(people.every((p) => p.sourceUrl?.startsWith('https://') && p.sourceName))
  assert.equal(requests.length, 3)
  assert.ok(requests.every((url) => !/97201|Portland/.test(url.href)))
  assert.equal(
    requests.find((u) => u.hostname.endsWith('census.gov'))?.searchParams.get('geometry'),
    '-122.6897,45.5078',
  )
  now.mock.mockImplementation(() => Date.UTC(2027, 0, 3, 17))
  assert.deepEqual(
    (await lookup()).map((p) => p.name),
    ['Senator Alex Example', 'Representative Other District'],
  )
})

test('multiple possible districts and out-of-state geometries never select a district office', async (t) => {
  feeds(t, [
    ...results.slice(0, 1),
    district(house, '2', 'Congressional District 2'),
    district(upper, '14', 'State Senate District 14', '53'),
    district(lower, '28', 'State House District 28', '53'),
  ])
  assert.deepEqual(
    (await lookup()).map((p) => p.name),
    ['Senator Alex Example'],
  )
})

test('a Census outage still allows a statewide senator and at-large representative', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    if (input.includes('unitedstates.github.io'))
      return new Response(federal.replaceAll(',OR,', ',AK,').replace(',1,E000002', ',0,E000002'))
    throw new Error('offline')
  })
  const people = await liveOfficials('99501', 'AK', 'Anchorage', 61.22, -149.89)
  assert.deepEqual(
    people.map((p) => p.district),
    ['AK', 'AK at large'],
  )
})

test('unavailable rosters return no invented contacts and invalid input triggers no requests', async (t) => {
  const { requests } = feeds(t, results, '<html>offline</html>', '')
  assert.deepEqual(await liveOfficials('97201', '../', '', 45, -122), [])
  assert.deepEqual(await liveOfficials('97201', 'OR', '', NaN, -122), [])
  assert.equal(requests.length, 0)
  assert.deepEqual(await lookup(), [])
})

test('browser checks the role in one record and marks recent snapshots only on temporary failures', async (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { value: {}, configurable: true })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  t.mock.method(Date, 'now', () => Date.UTC(2026, 11, 15))
  const id = 'ocd-person/11111111-1111-1111-1111-111111111111'
  const offices = [{ id, name: 'Pat Example', chamber: 'upper', seat: '14', slug: 'Pat-Example' }]
  let asOf = '2026-12-14'
  let status = 200
  let record = `id: ${id}
name: Pat Example
roles:
- start_date: 2001-01-01
  type: upper
  jurisdiction: ocd-jurisdiction/country:us/state:or/government
  district: '14'
- start_date: 2000-01-01
  end_date: 2001-01-01
  type: lower
  jurisdiction: ocd-jurisdiction/country:us/state:or/government
  district: '28'
`
  const expected =
    'https://raw.githubusercontent.com/openstates/people/main/data/or/legislature/Pat-Example-' +
    id.slice(-36) +
    '.yml'
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    if (input.endsWith('/officials/OR.json')) return Response.json({ state: 'OR', asOf, offices })
    if (input.includes('tigerweb.geo.census.gov')) return Response.json({ results })
    if (input === expected) return new Response(record, { status })
    return new Response('', { status: 404 })
  })
  const [pat] = await lookup()
  assert.equal(pat.name, 'Senator Pat Example')
  assert.equal(pat.sourceName, 'Open States')
  assert.ok(
    pat.sourceUrl?.startsWith('https://github.com/openstates/people/blob/main/data/or/legislature/'),
  )
  const good = record
  for (const mismatch of [
    good.replace('state:or', 'state:wa'),
    good.replace("district: '14'", "district: '15'"),
    good.replace('type: upper', 'type: lower'),
    good.replace('2001-01-01', '2900-01-01'),
    good.replace('type: upper', 'end_date: 2002-01-01\n  type: upper'),
    good.replace(id, 'ocd-person/other'),
  ]) {
    record = mismatch
    assert.deepEqual(await lookup(), [])
  }
  status = 404
  assert.deepEqual(await lookup(), [])
  status = 503
  assert.equal((await lookup())[0].sourceName, 'Open States snapshot · 2026-12-14')
  asOf = '2025-12-14'
  assert.deepEqual(await lookup(), [])
})

test('a repeated profile, mailbox or switchboard never identifies a single office', () => {
  const offices = [
    { profileUrl: 'https://example.gov/Smith', email: 'Member@example.gov', phone: '+1 555-555-2222' },
    { profileUrl: 'https://example.gov/smith/', email: 'member@example.gov', phone: '(555) 555-2222' },
    { email: 'other@example.gov' },
  ]
  removeSharedContacts(offices)
  assert.deepEqual(offices, [{}, {}, { email: 'other@example.gov' }])
})
