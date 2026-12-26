export type Source = { id: string; title: string; url: string }
export type Claim = { text: string; sources: string[] }
export type Profile = {
  name: string
  summary: string
  summarySources: string[]
  sections: { title: string; claims: Claim[] }[]
}
export type Compound = Profile & { slug: string; category: string }
export type Policy = Profile & { code: string; tier: string; reviewed: string; sources: Source[] }
export type Study = Source & {
  venue: string
  year: number
  compounds: string[]
  kind: string
  abstract: string
  chunks: { text: string; tags: string[] }[]
}
export type Answer = { message?: string; claims: Claim[]; sources: Source[]; mode?: string }
export type Bill = {
  id: string
  number: string
  code: string
  title: string
  status: string
  asOf: string
  url: string
  text: string
  summary: string[]
}
