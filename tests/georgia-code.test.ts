import { test } from 'node:test'
import assert from 'node:assert/strict'
import { georgiaCode, georgiaIndex } from '../scripts/updates/georgia-code'

// Bill identifiers in both pages of the 2026 signed legislation list. Use
// actual identifiers to exercise the same set check without storing the CMS.
const billNumbers = {
  hb: '115 117 134 141 162 165 185 219 244 256 295 297 304 328 334 350 369 382 413 414 438 439 445 447 455 463 466 483 506 530 535 541 549 571 651 659 668 717 750 847 857 858 877 896 907 935 936 937 938 939 940 941 943 944 945 946 952 953 956 966 973 974 982 983 985 986 987 998 999 1000 1005 1009 1015 1020 1024 1026 1029 1030 1037 1057 1067 1074 1075 1083 1084 1086 1090 1092 1093 1096 1097 1107 1112 1118 1120 1121 1123 1128 1129 1131 1138 1139 1140 1155 1159 1161 1164 1168 1169 1170 1172 1181 1185 1186 1187 1193 1195 1199 1200 1202 1203 1205 1208 1209 1213 1215 1230 1234 1241 1245 1246 1247 1254 1258 1261 1266 1268 1272 1275 1277 1278 1283 1284 1293 1297 1302 1307 1310 1316 1317 1321 1328 1329 1340 1341 1344 1349 1356 1357 1358 1359 1367 1374 1375 1379 1391 1404 1408 1415 1424 1434 1435 1440 1452 1453 1470 1484 1485 1487 1488 1489 1491 1492 1496 1500 1503 1504 1507 1508 1513 1514 1515 1519 1525 1526 1527 1528 1529 1530 1531 1534 1535 1536 1537 1538 1539 1540 1541 1542 1543 1544 1545 1547 1548 1549 1550 1551 1552 1553 1555 1556 1557 1558 1559 1560 1562 1563 1564 1565 1566 1567 1568 1569 1570 1571 1573 1575 1576 1578 1580 1581 1582 1583 1587 1588 1594 1595 1598 1599 1601 1602',
  sb: '33 76 111 143 146 148 150 160 162 170 179 195 207 216 218 220 261 284 285 293 306 316 317 348 349 350 351 359 369 383 384 395 399 402 403 406 407 420 427 428 430 431 432 433 435 439 441 443 444 447 452 457 469 470 472 485 489 494 500 503 523 524 535 540 542 543 544 545 547 551 552 553 556 566 567 570 574 575 587 589 591 601 605 609 612 613 616 618 619 620 621 622 623 625',
  hr: '251 1008 1050 1051 1243 1300',
  sr: '624',
}

const archive = 'https://www.legis.ga.gov/api/legislation/document/'
const records = ['20252026/246942', '20252026/248539', '20252026/247231', '2026EX/249745'].map(
  (id) => archive + id,
)
function fixtures() {
  const directory = 'https://gov.georgia.gov/executive-action/legislation/signed-legislation'
  const regular = directory + '/2026'
  const special = regular + '-special-session'
  const signed = (key: string) =>
    'https://gov.georgia.gov/document/2026-signed-legislation/' + key + '/download'
  const anchor = (path: string) =>
    '<a href="' + path.replace('https://gov.georgia.gov', '') + '">Link</a>'
  const all = Object.entries(billNumbers).flatMap(([prefix, numbers]) =>
    numbers.split(' ').map((n) => anchor(signed(prefix + '-' + n))),
  )
  const sb3ex =
    'https://gov.georgia.gov/document/2026-special-session-signed-legislation/sb-3ex/download'
  const pages: Record<string, string> = {
    [directory]: anchor(regular) + anchor(special),
    [regular]: all.slice(0, 250).join(' ') + '?page=1',
    [regular + '?page=1']: all.slice(250).join(' ') + '?page=0',
    [special]: anchor(sb3ex),
  }
  const documents: Record<string, string> = {
    [georgiaIndex]:
      'SUMMARY OF GENERAL STATUTES ENACTED GENERAL ASSEMBLY OF GEORGIA 2026 Act 390; HB 1329 Act 476; HB 382 Act 712; SB 220 O.C.G.A. INDEX ' +
      ['HB 1329', 'HB 382', 'SB 220']
        .map((bill) => 'Code Section 16-13-25; amended ........' + bill)
        .join(' '),
    [records[0]]:
      '26 LC 65 0071/AP House Bill 1329 (AS PASSED HOUSE AND SENATE) SECTION 1. 16-13-25 subparagraph (E) of paragraph (16) alkyl, halide, cyano SECTION 2. unrelated text',
    [records[1]]:
      '26 LC 46 1487S/AP House Bill 382 (AS PASSED HOUSE AND SENATE) SECTION 2. 16-13-25 lysergide tartrate SECTION 3. crystalline polymorph psilocybin SECTION 4. unrelated text SECTION 8. Section 2 Section 3 effective only if Food and Drug Administration Drug Enforcement Administration 21 U.S.C. Section 812 SECTION 9.',
    [records[2]]:
      '26 SB 220/AP Senate Bill 220 SECTION 3-9. 16-13-25 subparagraph (P) of paragraph (3) medical cannabis SECTION 3-10.',
    [records[3]]: '26 LC 47 4417S Senate Bill 3EX Chapter 2 of Title 21 unrelated text SECTION 6.',
  }
  const supplement =
    'OFFICIAL CODE OF GEORGIA ANNOTATED 2025 Supplement 16-13-25. Schedule I. The controlled substances (I) Lysergic acid diethylamide (N) Psilocybin (P) Tetrahydrocannabinol (16) The N-substituted benzimidazole ' +
    'test '.repeat(3700) +
    '(22) Flubromazolam. History. unrelated text'
  const get = async (url: string) => {
    assert.equal(new URL(url).origin, 'https://www.legis.ga.gov')
    return url.endsWith('t16-ch12-17-%28v14b%29-pdf.pdf') ? supplement : documents[url]
  }
  const run = () => georgiaCode(get, async (url) => pages[url])
  return { run, pages, documents, directory, regular, special, signed, anchor }
}

test('Georgia isolates the Schedule I baseline, indexed clauses and conditional section', async () => {
  const r = await fixtures().run()
  assert.equal(r.partial, false)
  assert.doesNotMatch(r.body, /unrelated text/)
  for (const part of [
    'alkyl, halide, cyano',
    'medical cannabis',
    'effective only if',
    'lysergide tartrate',
    'crystalline polymorph psilocybin',
  ])
    assert.ok(r.body.includes(part))
  assert.ok(r.citations.some((c) => c.url.startsWith(georgiaIndex)))
  for (const record of records) assert.ok(r.citations.some((c) => c.url.split('#')[0] === record))
  assert.ok(r.citations.every((c) => !c.url.endsWith('/download')))
  assert.match(r.note, /2025.*2026.*HB 382/)
})

test('Georgia surfaces additional sessions, signed documents or amendments without following arbitrary links', async () => {
  const { run, directory, pages, regular, special, documents, signed, anchor } = fixtures()
  const baseline = await run()
  for (const key of [directory, regular, special, georgiaIndex]) {
    const collection = key === georgiaIndex ? documents : pages
    const before = collection[key]
    collection[key] +=
      key === directory
        ? anchor(directory + '/2027')
        : key === georgiaIndex
          ? ' Code Section 16-13-25; amended ........SB 408'
          : anchor(signed('sb-99999'))
    const r = await run()
    assert.equal(r.partial, true)
    assert.match(r.note, /changed/)
    assert.notEqual(r.body, baseline.body)
    collection[key] = before
  }
})

test('Georgia fails closed on an empty second page, a missing index entry or missing conditional text', async () => {
  const { run, regular, pages, documents } = fixtures()
  pages[regular + '?page=1'] = 'Server unavailable'
  await assert.rejects(run(), /index|list/)
  for (const [key, marker] of [
    [georgiaIndex, 'amended ........SB 220'],
    [records[1], 'effective only if'],
  ]) {
    const next = fixtures()
    next.documents[key] = documents[key].replace(marker, '')
    await assert.rejects(next.run(), /Georgia/)
  }
})

test('Georgia rejects substituted Assembly drafts and same-size changes to the governor list', async () => {
  for (const url of records) {
    const { documents, run } = fixtures()
    documents[url] = documents[url].replace(/^26 /, '25 ')
    await assert.rejects(run(), /Incorrect Georgia act/)
  }
  const { pages, regular, run } = fixtures()
  pages[regular] = pages[regular].replace('/hb-115/download', '/hb-116/download')
  assert.equal((await run()).partial, true)
})
