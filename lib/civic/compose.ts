import type { z } from 'zod'
import type { draftSchema } from './draft'
import type { Angle, Format, Level } from './shared'
import { unsafe } from '../safety'

type Pair = { request: string; question: string }
type Topic = [subject: string, written: string, spoken: string]
type Rank = (query: string, texts: string[]) => Promise<number[] | null>

const action: Record<Level, Record<Format, string>> = {
  Local: {
    email: 'Please invite residents to a community forum on ',
    phone: 'Please hold a local meeting on ',
  },
  State: {
    email: 'Please seek public testimony at a state hearing on ',
    phone: 'Please ask for a state hearing on ',
  },
  Federal: {
    email: 'Please request a congressional briefing on ',
    phone: 'Please ask Congress to review ',
  },
}

// Keep the follow-up paired with the subject. Only these reviewed words can appear
// in the composed paragraph, regardless of the ranking query or model output.
const topics: Record<Angle, Topic[]> = {
  'Veteran mental health': [
    [
      'veterans’ priorities for mental health research',
      'How could veterans and family caregivers help decide which outcomes researchers should track?',
      'Could veterans help choose the research questions?',
    ],
    [
      'privacy for veterans in mental health studies',
      'What safeguards would keep personal health information out of public testimony?',
      'Could veterans comment without sharing their records?',
    ],
    [
      'rural veterans’ participation in research discussions',
      'Would your office invite rural veterans’ groups to submit comments by phone or in writing?',
      'Could rural veterans join by phone?',
    ],
  ],
  'Treatment-resistant depression': [
    [
      'long-term follow-up in depression trials',
      'How could researchers track both daily functioning and adverse events after a trial ends?',
      'How would researchers track longer-term harms?',
    ],
    [
      'transparency in research on treatment-resistant depression',
      'Would your office support public reporting of inconclusive findings as well as positive results?',
      'Could the public see inconclusive results too?',
    ],
    [
      'patient input on depression research',
      'How could people with persistent depression help define meaningful changes in daily life?',
      'Could patients help choose what to measure?',
    ],
  ],
  'End-of-life care': [
    [
      'voluntary consent in end-of-life research',
      'What protections would let patients decline a study without pressure or fear of losing care?',
      'How would patients be protected from pressure?',
    ],
    [
      'the role of caregivers in palliative care studies',
      'How could families share concerns while keeping the patient’s own wishes central?',
      'Could family caregivers share their concerns?',
    ],
    [
      'language barriers in hospice research',
      'What support would help patients discuss study risks with a qualified interpreter?',
      'Would patients have an interpreter available?',
    ],
  ],
  'Personal liberty': [
    [
      'privacy protections in proposed research registries',
      'What limits would apply to sharing personal information beyond the original study?',
      'Could you explain who could see the records?',
    ],
    [
      'the right to decline participation in research',
      'How would a proposal protect people who withdraw their consent after enrollment?',
      'How could someone opt out later?',
    ],
    [
      'independent review of proposed limits on individual choice',
      'What process would let residents challenge a restriction they consider excessive?',
      'Where could residents raise objections?',
    ],
  ],
  'Healthcare cost reduction': [
    [
      'the full cost of supervision and follow-up care',
      'Would a budget estimate include staffing and long-term monitoring before projecting savings?',
      'Would the budget include staff time?',
    ],
    [
      'out-of-pocket costs for patients and families',
      'How would a cost comparison account for travel expenses and time away from work?',
      'Would estimates cover travel costs too?',
    ],
    [
      'independent review of projected healthcare savings',
      'Could your office request a public comparison with existing services that explains the assumptions?',
      'What would the savings be compared with?',
    ],
  ],
}

export async function compose(
  input: z.infer<typeof draftSchema>,
  rank: Rank,
  note?: string,
): Promise<Pair | null> {
  try {
    const { office, angle, format } = input
    const concern = note?.trim() || ''
    if (unsafe([office.name, office.district, office.committee, concern].join(' '))) return null
    const choices = topics[angle].map(([subject, written, spoken]) => ({
      request: action[office.level][format] + subject + '.',
      question: format === 'phone' ? spoken : written,
    }))
    // Keep resident names and district labels out of the on-device ranking query.
    const query = [concern, office.committee, angle].filter(Boolean).join(' ')
    const order = await rank(
      query,
      topics[angle].map(([subject, written]) => subject + '. ' + written),
    )
    if (!order?.length || !Number.isInteger(order[0])) return null
    const result = choices[order[0]]
    return result && !unsafe(result.request + ' ' + result.question) ? result : null
  } catch {
    return null
  }
}
