import assert from 'node:assert/strict'
import { test } from 'node:test'
import { govInfoPart } from '../scripts/updates/govinfo'

const part = `<DIV5 N="1308" NODE="21:9.0.1.1.9" TYPE="PART">
<HEAD>PART 1308—SCHEDULES OF CONTROLLED SUBSTANCES
</HEAD>
<DIV8 N="§ 1308.11" NODE="21:9.0.1.1.9.0.32.4" TYPE="SECTION"><HEAD>§ 1308.11   Schedule I.</HEAD></DIV8>
<DIV8 N="§ 1308.15" TYPE="SECTION"></DIV8>
</DIV5>`
const chapter = `<DIV3 N="II" NODE="21:9.0.1" TYPE="CHAPTER">
<HEAD> CHAPTER II—DRUG ENFORCEMENT ADMINISTRATION, DEPARTMENT OF JUSTICE</HEAD>
<DIV5 N="1307" TYPE="PART">Other reference to lysergide</DIV5>
${part}</DIV3>`
const volumes = Array.from({ length: 9 }, (_, i) => {
  const stamp = i === 8 ? 'Feb. 29, 2024' : i === 4 ? 'Sept. 22, 2024 (fm)' : 'July 5, 2023'
  return `<ECFRBRWS><AMDDATE>${stamp}
</AMDDATE>
<DIV1 N="${i + 1}" NODE="21:${i + 1}" TYPE="TITLE">
${i === 8 ? chapter : '<DIV3 N="I" TYPE="CHAPTER">FDA</DIV3>'}
</DIV1></ECFRBRWS>`
})
const title = `<?xml version="1.0" encoding="UTF-8" ?>
<DLPSTEXTCLASS><HEADER><IDNO TYPE="title">
21</IDNO></HEADER><TEXT><BODY>${volumes.join('\n')}</BODY></TEXT></DLPSTEXTCLASS>`

test('GovInfo isolates Part 1308, preserves printed headings and distinguishes volume and title amendments', () => {
  assert.deepEqual(govInfoPart(title), {
    xml: part.replaceAll('N="§ ', 'N="'),
    amended: '2024-02-29',
    titleAmended: '2024-09-22',
  })
})

test('GovInfo rejects incomplete XML, wrong titles, missing volumes and misplaced or duplicate parts', () => {
  for (const malformed of [
    title.slice(0, -10),
    title.replace('</DIV8>', '</DIV7>'),
    title.replace('21</IDNO>', '20</IDNO>'),
    title.replace(volumes[0], ''),
    title.replace(volumes[1], volumes[2]),
    title.replace('NODE="21:9"', 'NODE="22:9"'),
    title.replace('N="II"', 'N="III"'),
    title.replace('DRUG ENFORCEMENT', 'OTHER'),
    title.replace('SCHEDULES OF CONTROLLED SUBSTANCES', 'OTHER'),
    title.replace(part, part + part),
    title.replace(part, ''),
    title.replace(part, '<!--' + part + '-->'),
    title.replace(chapter, chapter.replace(part, '') + part),
  ])
    assert.throws(() => govInfoPart(malformed), /GovInfo/)
})

test('GovInfo rejects invalid or ambiguous amendment dates in any volume', () => {
  for (const stamp of [
    '',
    'Feb. 29, 2023',
    'Jan. 32, 2024',
    'June 0, 2025',
    'Oct. 7, 9999',
    'Bad 1, 2024',
    'May 12, 2024</AMDDATE><AMDDATE>May 3, 2023',
  ]) {
    assert.throws(() => govInfoPart(title.replace('July 5, 2023', stamp)), /GovInfo/)
  }
})
