import type { Generate } from './generator'
import type { Angle, Level, Format } from '../civic/shared'
import { unsafe } from '../safety'

// The introduction and signature are rendered separately. The model sees
// the policy issue and a local concern, never the sender or email address.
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
  const instruction = `You write for a constituent. The introduction already covers the issue. In two concise sentences, first ask the official to organize ${action} on the issue. Use the constituent’s concern to make the request specific. Next ask how residents can take part or send comments. Use natural ${input.format === 'phone' ? 'spoken' : 'written'} English, one sentence per line. No extra facts, no greeting, names, policy claims, promises or closing.`
  const grammar = String.raw`root ::= "Please " ("organize " | "hold " | "consider " | "schedule " | "request ") "${action}" (" on " | " about " | " to discuss ") topic ".\n" question "?" | "REFUSE"
topic ::= [a-zA-Z] [a-zA-Z ,'-]{7,85} [a-zA-Z]
question ::= ("How can residents " | "How could residents " | "Could your office share how residents can " | "How can we ") ("give " | "share " | "provide " | "submit " | "take part " | "join " | "contribute " | "participate ") [a-zA-Z] [a-zA-Z ,'-]{1,58} [a-zA-Z]`
  const draft = await generate(
    instruction,
    JSON.stringify({ issue: input.angle, concern: concern || input.focus, committee: input.committee }),
    grammar,
    124,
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
  if (!request || !question || extra !== undefined) return
  return { request, question }
}
