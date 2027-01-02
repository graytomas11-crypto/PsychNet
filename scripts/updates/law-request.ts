import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { lawbook } from './california'

const run = promisify(execFile)
const marker = 'PsychNet-Download'
export const maxText = 20_000_000

// The 2027 Board lawbook is a 46 MB PDF. Keep every other response and
// extracted text at the existing limit. Match the entire registered URL.
export function byteLimit(url: string) {
  return url === lawbook ? 64_000_000 : maxText
}

// Never forward curl command lines, headers, queries, redirects or bodies
// into the public CI log. A redirect may have reached a different publisher.
export function failureSummary(url: string, stderr: string, code: unknown) {
  const origin = new URL(url).hostname
  const meta = stderr.match(/(?:^|\n)PsychNet-Download (\d{3}) ([^\r\n]+)\r?\n?$/)
  let host = origin
  if (meta) {
    try {
      const target = new URL(meta[2])
      if (target.protocol === 'https:' && /^[a-z0-9.-]+$/.test(target.hostname)) host = target.hostname
    } catch {
      // Keep the known origin when a request stopped before a response.
    }
  }
  const status = meta && meta[1] !== '000' ? 'HTTP ' + meta[1] : 'no HTTP response'
  const cause =
    code === 63 || code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
      ? 'size limit'
      : code === 28
        ? 'timeout'
        : Number.isInteger(code)
          ? 'curl ' + code
          : 'transport error'
  return [origin, ...(host === origin ? [] : ['to', host]), status, cause].join(' ')
}

// Some intermediaries serve a challenge HTML page under HTTP 200.
// Only recognize explicit block titles, never ordinary inline scripts.
export function challengePage(body: Buffer) {
  const head = body.subarray(0, 8192).toString('utf8')
  return (
    /<html\b/i.test(head) &&
    /<title>\s*(?:Just a moment\.\.\.|Access Denied|Attention Required! \| Cloudflare|Request Rejected)\s*<\/title>/i.test(
      head,
    )
  )
}

export async function lawRequest(url: string) {
  const limit = byteLimit(url)
  let result
  try {
    result = await run(
      'curl',
      [
        '-q',
        '-fsSL',
        '--compressed',
        '--proto',
        '=https',
        '--proto-redir',
        '=https',
        '--max-filesize',
        String(limit),
        '--max-time',
        '50',
        '--connect-timeout',
        '15',
        '--max-redirs',
        '5',
        '-A',
        'PsychNet/2.0 (+https://github.com/graytomas11-crypto/PsychNet)',
        '--write-out',
        '%{stderr}\n' + marker + ' %{http_code} %{url_effective}\n',
        '--',
        url,
      ],
      { encoding: 'buffer', maxBuffer: limit, timeout: 55000 },
    )
  } catch (error) {
    const failure = error as { code?: unknown; stderr?: Buffer }
    const message = failureSummary(url, String(failure.stderr ?? ''), failure.code)
    // Record failed reads even when an independent publication recovers.
    console.warn('Law download failed', message)
    throw Error(message)
  }
  const { stdout, stderr } = result
  if (
    !stderr.toString().includes('\n' + marker + ' 200 ') ||
    !stdout.length ||
    challengePage(stdout) ||
    stdout.length > limit ||
    (url === lawbook && stdout.subarray(0, 4).toString() !== '%PDF')
  ) {
    const status = stderr.toString().match(/\nPsychNet-Download (\d{3}) /)?.[1]
    const message = new URL(url).hostname + ' HTTP ' + (status ?? 'unknown') + ' unexpected response'
    console.warn('Law download rejected', message)
    throw Error(message)
  }
  return stdout
}
