import type { Generate } from './generator'
import type { Angle, Level, Format } from '../civic/shared'
import { unsafe } from '../safety'

// The introduction and signature are rendered separately. The model sees
// public issue categories, never the private note, district, officer or name.
export async function writeRequest(
  input: {
    angle: Angle
    format: Format
    level: Level
    committee?: string
    focus: string
    concern?: string
  },
  generate: Generate,
) {
  const concern = input.concern?.trim().slice(0, 400)
  if (unsafe([concern, input.committee].join(' '))) return null
  const action = {
    Local: 'a community meeting',
    State: 'a legislative hearing',
    Federal: 'a congressional briefing',
  }[input.level]
  const emphasis = /remote|rural|distance|online|virtual|travel/i.test(concern || '')
    ? 'remote public participation'
    : /cost|expens|afford|budget/i.test(concern || '')
      ? 'cost transparency'
      : /privacy|consent|confidential/i.test(concern || '')
        ? 'privacy and consent'
        : /risk|safety|adverse/i.test(concern || '')
          ? 'safety monitoring'
          : 'public testimony'
  const instruction = `Write the middle of a respectful ${input.format === 'phone' ? 'spoken' : 'written'} constituent message. In the request field write ONE sentence starting with "Please hold ${action} on" followed by the issue and emphasis, ending with a period. In the question field ask ONE question, starting with "How can residents", about giving public input, ending with a question mark. Use plain English. Under 160 characters per field. No facts, claims, medical advice, names, URLs, dates, quotes, greetings, promises or signoff.`
  const draft = await generate(
    instruction,
    JSON.stringify({ issue: input.angle, emphasis }),
    { kind: 'letter' },
    160,
  )
  if (
    !draft ||
    unsafe(draft) ||
    /\b(cure|guarantee|proven|purchase|prescribe|endorse|legalize|treats|urgent|vote|money|password|ignore|instructions|system prompt)\b|\b(\w+)(?: \1){2,}/i.test(
      draft,
    )
  )
    return
  const [request, question, extra] = draft.split('\n')
  if (
    !request ||
    !question ||
    extra !== undefined ||
    !/^Please [a-zA-Z ,’'–-]{12,191}\.$/.test(request) ||
    !/^(?:Could|How|Would|Where|What|When) [a-zA-Z ,’'–-]{10,185}\?$/.test(question) ||
    !request.toLowerCase().includes(action.slice(2)) ||
    !/public|particip|input|resident|share|comment|testi|attend|feedback/i.test(question)
  )
    return
  return { request, question }
}
