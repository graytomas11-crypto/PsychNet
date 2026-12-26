import { XMLValidator } from 'fast-xml-parser'

export const govInfoUrl = 'https://www.govinfo.gov/bulkdata/ECFR/title-21/ECFR-title21.xml'

const months =
  'January February March April May June July August September October November December'.split(' ')

// AMDDATE belongs to each volume. It is neither the HTTP publication time
// nor a current-through date. Some volumes have a trailing "(fm)" marker.
function amendment(stamp: string) {
  const match = /^([A-Z][a-z]+)\.?\s+(\d{1,2}),\s+(\d{4})(?:\s+\(fm\))?$/.exec(stamp.trim())
  if (!match) throw Error('Missing GovInfo amendment date')
  const [, name, day, year] = match
  const month = months.findIndex(
    (m) => m === name || m.slice(0, 3) === name || (name === 'Sept' && m === 'September'),
  )
  const time = Date.UTC(Number(year), month, Number(day))
  const iso = new Date(time).toISOString().slice(0, 10)
  if (
    month < 0 ||
    time > Date.now() ||
    iso !== year + '-' + String(month + 1).padStart(2, '0') + '-' + day.padStart(2, '0')
  )
    throw Error('Invalid GovInfo amendment date')
  return iso
}

// GPO eCFR XML User Guide § 3.5. Never let matches in unrelated FDA or
// DEA parts feed the extra-name check for Georgia's conditional provisions.
export function govInfoPart(xml: string): { xml: string; amended: string; titleAmended: string } {
  if (
    xml.includes('<!') ||
    XMLValidator.validate(xml) !== true ||
    !/^\s*(?:<\?xml[^>]*>\s*)?<DLPSTEXTCLASS>\s*<HEADER>/.test(xml) ||
    !/<IDNO TYPE="title">\s*21\s*<\/IDNO>/.test(xml) ||
    !/<\/HEADER>\s*<TEXT>\s*<BODY>\s*<ECFRBRWS>/.test(xml) ||
    !/<\/ECFRBRWS>\s*<\/BODY>\s*<\/TEXT>\s*<\/DLPSTEXTCLASS>\s*$/.test(xml)
  )
    throw Error('Invalid GovInfo Title 21 document')

  const volumes = [...xml.matchAll(/<ECFRBRWS>([\s\S]*?)<\/ECFRBRWS>/g)]
  if (
    volumes.length < 9 ||
    volumes.length !== xml.match(/<AMDDATE\b/g)?.length ||
    volumes.length !== xml.match(/<DIV1\b/g)?.length ||
    xml.match(/<DIV5\b[^>]*\sN=["']1308["']/g)?.length !== 1
  )
    throw Error('Missing or duplicate GovInfo volume or part')

  let titleAmended = '',
    amended = '',
    part = ''
  for (const [index, [, volume]] of volumes.entries()) {
    const header = /^\s*<AMDDATE>([^<]+)<\/AMDDATE>\s*<DIV1 N="(\d+)" NODE="21:\2" TYPE="TITLE">/.exec(
      volume,
    )
    if (!header || header[2] !== String(index + 1)) throw Error('Wrong GovInfo title or volume')
    const date = amendment(header[1])
    if (date > titleAmended) titleAmended = date
    if (!volume.includes('<DIV5 N="1308"')) continue
    const chapter = volume.match(
      /<DIV3 N="II"[^>]* TYPE="CHAPTER">\s*<HEAD>\s*CHAPTER II[—-]DRUG ENFORCEMENT ADMINISTRATION[^<]*<\/HEAD>[\s\S]*?<\/DIV3>/,
    )?.[0]
    const target = chapter?.match(
      /<DIV5 N="1308"[^>]* TYPE="PART">\s*<HEAD>PART 1308[—-]SCHEDULES OF CONTROLLED SUBSTANCES\s*<\/HEAD>[\s\S]*?<\/DIV5>/,
    )?.[0]
    if (!target) throw Error('Invalid GovInfo DEA chapter or Part 1308')
    part = target.replace(/<DIV8\s+N="§\s*(?=1308\.)/g, '<DIV8 N="')
    amended = date
  }
  if (!part) throw Error('Missing GovInfo Part 1308')
  return { xml: part, amended, titleAmended }
}
