export const levels = ['Local', 'State', 'Federal'] as const
export type Level = (typeof levels)[number]
export type Representative = {
  id: string
  level: Level
  name: string
  district: string
  committee?: string
  email?: string
  phone?: string
  profileUrl?: string
  sourceName?: string
  sourceUrl?: string
  source: 'sample' | 'openstates' | 'manual' | 'congress' | 'state' | 'local'
}

export type Lookup = {
  city: string
  state: string
  people: Representative[]
}

export const angles = [
  'Veteran mental health',
  'Treatment-resistant depression',
  'End-of-life care',
  'Personal liberty',
  'Healthcare cost reduction',
] as const
export type Angle = (typeof angles)[number]
export type Format = 'email' | 'phone'

export const directories = {
  Local: 'https://www.usa.gov/local-governments',
  State: 'https://www.usa.gov/elected-officials',
  Federal: 'https://www.house.gov/representatives/find-your-representative',
}

// Reject URI query/header delimiters even when the office address came
// directly from the provider. Never add a destination to demo mail.
export function validEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length < 255 && /^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(value)
}

export function mailLink(office: Representative, subject: string, body: string) {
  const address = office.source !== 'sample' && validEmail(office.email) ? office.email : ''
  return `mailto:${address}?subject=${encodeURIComponent(subject.replace(/[\r\n]/g, ' '))}&body=${encodeURIComponent(body)}`
}

export const officeText = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.trim().length > 0 &&
  value.length <= 120 &&
  /^[\p{L}\p{M}\d .,()&'’\-\u2010-\u2014]+$/u.test(value)
