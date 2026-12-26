import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rule } from '../scripts/updates/rules'
import { lawText } from '../scripts/updates/laws'

const unexpected = async (url: string): Promise<string> => {
  throw Error('Unexpected download ' + url)
}

function indiana(overrides = {}) {
  const heading = (n: number, name: string) =>
    '<h1 id="856-2-2-' + n + '"><a>856 IAC 2-2-' + n + '</a> Schedule ' + name + '</h1>'
  const article = {
    edition_year: 2027,
    title_num: '856',
    article_num: '2',
    agency_name: 'Indiana Board of Pharmacy',
    article_name: 'ARTICLE 2. CONTROLLED SUBSTANCES',
    doc_html: [
      '<a href="#856-2-2-2">856 IAC 2-2-2</a> unrelated text',
      heading(2, 'I'),
      'Authority: IC 35-48-3-1 Affected: IC 35-48-2-4 Sec. 2. (a) Schedule I shall consist of psilocybin',
      'test '.repeat(2200),
      heading(3, 'II'),
      'unrelated text',
      heading(4, 'III'),
      'Authority: IC 35-48-3-1 Affected: IC 35-48-2-8 Sec. 4. (a) Schedule III shall consist of ketamine',
      'test '.repeat(1200),
      heading(5, 'IV'),
    ].join(' '),
    ...overrides,
  }
  return async (url: string) => {
    const base = 'https://drxya2s1hkmtl.cloudfront.net/api/'
    if (url === base + 'adminCodeEditions') {
      return JSON.stringify({
        iar_iac_edition_list: [
          { edition_year: 2026, folder_name: 'iac2026' },
          { edition_year: 2027, folder_name: 'iac2027' },
        ],
      })
    }
    assert.equal(
      url,
      base + 'adminCodeArticle?doc_stage=public&edition_year=2027&title_num=856&article_num=2',
    )
    return JSON.stringify({ iar_iac_article_doc: article })
  }
}

test('Indiana follows the current Register edition and isolates each rule from navigation and adjacent schedules', async () => {
  const one = await rule('IN1', unexpected, indiana(), lawText)
  const three = await rule('IN3', unexpected, indiana(), lawText)
  assert.equal(one.edition, '2027')
  assert.equal(one.url, 'https://iar.iga.in.gov/code/current/856/2#856-2-2-2')
  assert.equal(three.url, 'https://iar.iga.in.gov/code/current/856/2#856-2-2-4')
  assert.match(one.body, /psilocybin/)
  assert.doesNotMatch(one.body, /ketamine|unrelated/)
  assert.match(three.body, /ketamine/)
  assert.doesNotMatch(three.body, /psilocybin|unrelated/)
})

test('Indiana rejects mismatched editions, unrelated agencies and incomplete articles', async () => {
  for (const override of [
    { edition_year: 2026 },
    { agency_name: 'Other board' },
    { doc_html: '<p>Ketamine</p>' },
  ]) {
    await assert.rejects(rule('IN3', unexpected, indiana(override), lawText), /Indiana/)
  }
})

const tn = 'https://s3.amazonaws.com/publications.tnsosfiles.com/rules/0940/'
const entry = '<a href="../../../rules/0940/0940-06/0940-06-01.20261220.pdf">0940-06-01</a>'
const index =
  (link = entry) =>
  async (url: string) => {
    assert.equal(url, tn + '0940.htm')
    return 'Tennessee Secretary of State Official Compilation of Rules and Regulations ' + link
  }
const compilation = [
  'RULES OF THE TENNESSEE DEPARTMENT OF MENTAL HEALTH AND SUBSTANCE ABUSE SERVICES',
  'CHAPTER 0940-06-01 CONTROLLED SUBSTANCES',
  '0940-06-01-.01 Controlled Substances in Schedule I',
  '0940-06-01-.01 CONTROLLED SUBSTANCES IN SCHEDULE I.',
  '(1) Schedule I consists of the drugs psilocybin',
  'test '.repeat(4000),
  'Authority: T.C.A. Administrative History: Test December, 2026 (Revised) 1',
  '0940-06-01-.02 CONTROLLED SUBSTANCES IN SCHEDULE II. Other text December, 2026 (Revised) 2',
  '0940-06-01-.03 CONTROLLED SUBSTANCES IN SCHEDULE III.',
  '(1) Schedule III consists of the drugs ketamine',
  'test '.repeat(1500),
  'Authority: T.C.A. Administrative History: Test',
  '0940-06-01-.04 CONTROLLED SUBSTANCES IN SCHEDULE IV. December, 2026 (Revised) 3',
].join(' ')

test('Tennessee resolves only the indexed publication, derives page numbers and reads the correct schedules', async () => {
  const pdf = tn + '0940-06/0940-06-01.20261220.pdf'
  const get = async (url: string) => {
    assert.equal(url, pdf)
    return compilation
  }
  const one = await rule('TN1', get, index(), lawText)
  const three = await rule('TN3', get, index(), lawText)
  assert.equal(one.edition, '20261220')
  assert.equal(one.url, pdf + '#page=1')
  assert.doesNotMatch(one.body, /\(Revised\)/)
  assert.equal(three.url, pdf + '#page=3')
  assert.match(one.body, /psilocybin/)
  assert.doesNotMatch(one.body, /ketamine|Other text/)
  assert.match(three.body, /ketamine/)
  assert.doesNotMatch(three.body, /psilocybin|Other text/)
})

test('Tennessee refuses untrusted links, ambiguous or invalid editions, wrong revisions and incomplete PDFs', async () => {
  for (const link of [
    entry + entry,
    entry.replace('../../../', 'https://other.example/'),
    entry.replace('20261220', '20261330'),
  ]) {
    await assert.rejects(rule('TN1', unexpected, index(link), lawText), /Tennessee/)
  }
  for (const text of [
    compilation.replaceAll('December, 2026', 'January, 2025'),
    compilation.split('0940-06-01-.04')[0],
  ]) {
    await assert.rejects(
      rule('TN3', async () => text, index(), lawText),
      /Tennessee/,
    )
  }
  await assert.rejects(rule('TN2', unexpected, unexpected, lawText), /Unknown schedule/)
})
