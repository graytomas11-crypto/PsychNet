import { policies } from './content'
import states from '@/data/states.json'
import type { Policy } from './types'

export const federal = policies.find((p) => p.code === 'US')!
export function jurisdiction(input: string): Policy | undefined {
  const code = input.toUpperCase()
  const profile = policies.find((p) => p.code === code)
  if (profile) return profile
  const state = states.find((s) => s.code === code)
  if (!state) return undefined
  return {
    ...federal,
    code,
    name: state.name,
    tier: 'unknown',
    summary:
      'State and local laws have not been reviewed for ' +
      state.name +
      '. Federal baseline only. ' +
      federal.summary,
  }
}
