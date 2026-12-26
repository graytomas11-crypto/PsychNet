import { livePages } from '../hosting'
import { safetyPrompt, unsafe } from '../safety'

// AI Horde explicitly permits unauthenticated chat completions. The browser
// only submits reviewed text, vocabulary choices or public category labels.
// No login token, user prompt, pasted text, recipient or note goes to a worker.
export const url = 'https://oai.aihorde.net/v1/chat/completions'
export const model = 'koboldcpp/Llama-3.2-3B-Instruct'
export const modelName = 'Llama 3.2 · AI Horde'
const preference = 'psychnet.hosted.v1'
type Status = 'ready' | 'writing' | 'off' | 'error'
let phase: Status = 'ready'
let active: AbortController | undefined
const listeners = new Set<() => void>()
export function subscribe(callback: () => void) {
  listeners.add(callback)
  return () => {
    listeners.delete(callback)
  }
}
export const getServerState = (): Status => 'ready'
export const getState = () => phase
function publish(next: Status) {
  phase = next
  listeners.forEach((fn) => fn())
}
export function restoreGenerator() {
  try {
    if (localStorage.getItem(preference) === 'off') publish('off')
  } catch {
    /* private browsing */
  }
}
export function setHosted(value: boolean) {
  if (!value) active?.abort()
  try {
    localStorage.setItem(preference, value ? 'on' : 'off')
  } catch {
    /* tab only */
  }
  publish(value ? 'ready' : 'off')
}
export function cancelGeneration() {
  active?.abort()
}
export function enabled() {
  return livePages && typeof window !== 'undefined' && phase !== 'off' && !active
}

export type FormatPlan = { kind: 'research' | 'bill'; rows: string[][][] } | { kind: 'letter' }
export type Generate = (
  system: string,
  payload: string,
  plan: FormatPlan,
  maxTokens: number,
) => Promise<string | null>

type Field = { type: 'string'; enum?: string[] }
// Mask fixed spans locally. Only variable spans supplied by the editorial
// tables can reach the schema, never verbatim spans from a pasted bill.
export function schemaFor(plan: FormatPlan) {
  const properties: Record<string, Field> = {}
  if (plan.kind === 'letter') {
    properties.request = { type: 'string' }
    properties.question = { type: 'string' }
  } else {
    plan.rows.forEach((row, i) =>
      row.forEach((options, j) => {
        if (options.length > 1)
          properties['line' + (i + 1) + 'part' + (j + 1)] = { type: 'string', enum: options }
      }),
    )
  }
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false }
}
export function decode(plan: FormatPlan, obj: unknown): string | null {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null
  const values = obj as Record<string, unknown>
  const { required, properties } = schemaFor(plan)
  if (Object.keys(values).length !== required.length || !required.length) return null
  for (const field of required) {
    const text = values[field]
    const options = properties[field].enum
    if (typeof text !== 'string' || !text.trim() || (options && !options.includes(text))) return null
  }
  if (plan.kind === 'letter') return values.request + '\n' + values.question
  const join = plan.kind === 'bill' ? '' : ' '
  return plan.rows
    .map((row, i) =>
      row
        .map((options, j) =>
          options.length === 1 ? options[0] : values['line' + (i + 1) + 'part' + (j + 1)],
        )
        .join(join),
    )
    .join('\n')
}

export async function hostedCompletion(
  system: string,
  payload: string,
  plan: FormatPlan,
  maxTokens: number,
  signal: AbortSignal,
) {
  const schema = schemaFor(plan)
  if (
    !schema.required.length ||
    schema.required.length > 24 ||
    payload.length > 4500 ||
    maxTokens > 512 ||
    unsafe(payload)
  )
    return null
  const request = {
    model,
    horde: { conformance: 'best_effort' },
    messages: [
      {
        role: 'system',
        content:
          safetyPrompt +
          '\n' +
          system +
          ' Write only the requested JSON object. Use each specified field exactly once.',
      },
      { role: 'user', content: payload },
    ],
    response_format: { type: 'json_schema', json_schema: { name: plan.kind, strict: true, schema } },
    max_tokens: maxTokens,
    temperature: 0.3,
  }
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      'Client-Agent': 'PsychNet:2.0:github.com/graytomas11-crypto/PsychNet',
    },
    body: JSON.stringify(request),
    signal,
  })
  if (!res.ok) return null
  const body = await res.json()
  const first = body.choices?.[0]
  if (
    body.model !== model ||
    first?.finish_reason !== 'stop' ||
    !(body.usage?.completion_tokens > 0) ||
    typeof first.message?.content !== 'string' ||
    first.message.content.length > 6000
  )
    return null
  const result = decode(plan, JSON.parse(first.message.content))
  if (!result || unsafe(result) || /REFUSE|https?:|www\.|<\||@/i.test(result)) return null
  return result
}

export const generate: Generate = async (system, payload, plan, maxTokens) => {
  if (!enabled()) return null
  const controller = (active = new AbortController())
  const timeout = setTimeout(() => controller.abort(), 40000)
  let ok = false
  publish('writing')
  try {
    const result = await hostedCompletion(system, payload, plan, maxTokens, controller.signal)
    if (!result || controller.signal.aborted) return null
    ok = true
    return result
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
    active = undefined
    if (getState() !== 'off') publish(ok ? 'ready' : 'error')
  }
}
