import { readFile } from 'node:fs/promises'
import { get } from 'node:https'
import { rootCertificates } from 'node:tls'
import { once } from 'node:events'
import { createHash } from 'node:crypto'

export type Section = { number: string; schedule: string; copy: string; minimum: number }
export type Reading = { body: string; digest: string; asOf?: string }

// The Illinois server sometimes omits the Sectigo OV R40 intermediate.
// Supply that public issuer only for these three requests. It cannot serve as
// a trust anchor. The chain must reach a built-in Node root, and HTTPS must
// verify the site name and validity dates. No global trust store changes.
export async function illinoisPage(url: string) {
  const target = new URL(url)
  if (
    target.origin !== 'https://www.ilga.gov' ||
    target.username ||
    target.password ||
    target.search ||
    !/^\/Documents\/legislation\/ilcs\/documents\/072005700K(?:20[48]|402)\.htm$/.test(target.pathname)
  )
    throw Error('Unknown Illinois source')
  const intermediate = await readFile(new URL('./sectigo-ov-r40.pem', import.meta.url), 'utf8')
  const req = get(target, {
    agent: false,
    ca: [...rootCertificates, intermediate],
    allowPartialTrustChain: false,
    rejectUnauthorized: true,
    signal: AbortSignal.timeout(20000),
    headers: { 'User-Agent': 'PsychNet/2.0 (+https://github.com/graytomas11-crypto/PsychNet)' },
  })
  const [res] = (await once(req, 'response')) as [import('node:http').IncomingMessage]
  if (res.statusCode !== 200) {
    res.destroy()
    throw Error('Illinois statute unavailable')
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of res) {
    size += chunk.length
    if (size > 1000000) throw Error('Unexpected section size')
    chunks.push(chunk)
  }
  if (!res.complete) throw Error('Incomplete Illinois document')
  return Buffer.concat(chunks)
}

function edition(text: string) {
  const found = /\bas saved (\d{1,2} [A-Za-z]{3,9} \d{4})\./.exec(text)
  if (!found) throw Error('Undated statutory copy')
  const ms = Date.parse(found[1] + ' 00:00:00 UTC')
  if (!Number.isFinite(ms) || ms > Date.now() + 86400000) throw Error('Invalid copy date')
  return new Date(ms).toISOString().slice(0, 10)
}

// Restrict comparisons and term searches to the named provision. Alaska
// prints the section heading separately. Illinois includes the amendment note.
export function readSection(section: Section, raw: string, secondary = false): Reading {
  const text = raw.replace(/&quot;/gi, '"').replace(/&amp;/gi, '&')
  const { number, schedule, minimum } = section
  const asOf = secondary ? edition(text) : undefined
  const alaska = number.startsWith('11.71.')
  const heading = alaska
    ? secondary
      ? 'AS ' + number + ' Schedule ' + schedule + ' '
      : 'Sec. ' + number + '. Schedule ' + schedule + '. '
    : '720 ILCS 570/' + number
  const position = text.indexOf(heading)
  if (position < 0 || position > 300) throw Error('Wrong or missing section')
  const start = alaska
    ? '(a) A substance shall be placed in schedule ' + schedule + ' '
    : 'Sec. ' +
      number +
      '. (a) The controlled substances listed in this Section are included in Schedule ' +
      schedule +
      '.'
  const offset = text.indexOf(start, position)
  const end = secondary ? text.indexOf(' Previous:', offset) : text.length
  if (offset < 0 || offset > 1100 || end <= offset) throw Error('Missing statutory text')
  const body = text.slice(offset, end).trim()
  // The final clause of each Alaska section and the Illinois source line
  // reject truncated responses. Keep any subsequent amendments for review.
  const tail = alaska
    ? number.endsWith('150')
      ? 'also known as PCC.'
      : 'including tramadol.'
    : '(Source: P.A.'
  const canonical = body.replace(/\s+/g, '')
  if (
    canonical.length < minimum ||
    !body.includes(tail) ||
    (!alaska && !/\.\s*\)$/.test(body)) ||
    /\bSec\. \d+\./.test(body.slice(start.length))
  )
    throw Error('Incomplete or mixed section')
  const digest = 'section-v1:' + createHash('sha256').update(canonical).digest('hex')
  return { body, digest, asOf }
}
