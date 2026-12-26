import { PDFDocument, StandardFonts, rgb, PDFName, PDFString, type PDFRef } from 'pdf-lib'
import { compounds, profileSources } from './content'
import { jurisdiction } from './policy'
import type { Profile, Source } from './types'

export function briefData(id: string) {
  const policy = jurisdiction(id)
  const compound = compounds.find((c) => c.slug === id)
  if (policy)
    return {
      profile: policy as Profile,
      sources: policy.sources,
      subtitle:
        'PSILOCYBIN POLICY   /   ' +
        (policy.tier === 'unknown' ? 'FEDERAL ONLY' : 'REVIEWED') +
        '   ' +
        policy.reviewed,
    }
  if (compound)
    return {
      profile: compound as Profile,
      sources: profileSources(compound),
      subtitle: 'SCIENCE EXPLORER   /   ' + compound.category.toUpperCase(),
    }
}

export async function makeBrief({
  profile,
  sources,
  subtitle,
}: {
  profile: Profile
  sources: Source[]
  subtitle: string
}) {
  const doc = await PDFDocument.create()
  doc.setTitle(profile.name + ' | PsychNet fact sheet')
  const [sans, bold, serif] = await Promise.all(
    [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.TimesRomanBold].map((f) =>
      doc.embedFont(f),
    ),
  )
  const page = doc.addPage([612, 792])
  const green = rgb(0.08, 0.33, 0.26),
    ink = rgb(0.08, 0.18, 0.16),
    muted = rgb(0.26, 0.35, 0.33),
    line = rgb(0.82, 0.87, 0.84)
  const write = (s: string, x: number, y: number, size: number, font = sans, color = ink) =>
    page.drawText(s, { x, y, font, size, color })
  const rule = (y: number) =>
    page.drawLine({ start: { x: 44, y }, end: { x: 568, y }, thickness: 0.6, color: line })
  function wrap(s: string, size: number, max: number) {
    const lines: string[] = []
    for (const word of s.split(/\s+/)) {
      const last = lines.at(-1)
      if (!last || sans.widthOfTextAtSize(last + ' ' + word, size) > max) lines.push(word)
      else lines[lines.length - 1] += ' ' + word
    }
    return lines
  }
  const cite = (ids: string[]) =>
    ' ' + ids.map((id) => '[' + (sources.findIndex((s) => s.id === id) + 1) + ']').join(' ')
  write('PsychNet', 44, 742, 20, serif, green)
  write('EDUCATION    /    FACT SHEET', 427, 745, 9, bold, green)
  rule(728)
  write(subtitle, 44, 701, 9, bold, green)
  write(profile.name, 43, 662, 33, serif)
  const groups = [
    { title: '', claims: [{ text: profile.summary, sources: profile.summarySources }] },
    ...profile.sections,
  ]
  const references = sources.map((s, i) => ({
    ...s,
    lines: wrap(
      '[' +
        (i + 1) +
        ']  ' +
        s.title +
        '  ·  ' +
        (s.id.match(/^\d+$/) ? 'PMID ' + s.id : new URL(s.url).hostname.replace(/^www\./, '')),
      9,
      521,
    ),
  }))
  const refHeight = references.reduce((sum, r) => sum + r.lines.length * 11 + 5, 0)
  let size = 11.5
  function layout() {
    return groups.map((g) => ({
      title: g.title,
      lines: g.claims.flatMap((c) => wrap(c.text + cite(c.sources), size, 522)),
    }))
  }
  let items = layout()
  while (
    items.reduce((total, item) => total + item.lines.length * (size + 3.5) + (item.title ? 30 : 0), 0) +
      refHeight >
      533 &&
    size > 8.5
  ) {
    size -= 0.25
    items = layout()
  }
  const links: PDFRef[] = []
  function link(url: string, rect: number[]) {
    const annotation = doc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: rect,
      Border: [0, 0, 0],
      A: { Type: 'Action', S: 'URI', URI: PDFString.of(url) },
    })
    links.push(doc.context.register(annotation))
  }
  let y = 636
  for (const item of items) {
    if (item.title) {
      y -= 11
      write(item.title, 44, y, 13, bold, green)
      y -= 19
    }
    for (const row of item.lines) {
      let x = 44
      for (const part of row.split(/(\[\d+\])/)) {
        const width = sans.widthOfTextAtSize(part, size)
        const source = sources[Number(part.slice(1, -1)) - 1]
        if (source && part.startsWith('[')) {
          page.drawRectangle({
            x: x - 0.4,
            y: y - 2.5,
            width: width + 0.8,
            height: size + 2,
            color: rgb(0.87, 0.94, 0.9),
          })
          link(source.url, [x, y - 2, x + width, y + size])
          write(part, x, y, size, sans, green)
        } else if (part) write(part, x, y, size)
        x += width
      }
      y -= size + 3.5
    }
  }
  y -= 7
  rule(y)
  y -= 20
  write('SOURCES    /    SELECT A TITLE TO OPEN', 44, y, 9, bold, green)
  y -= 15
  for (const r of references) {
    const top = y + 9
    for (const row of r.lines) {
      write(row, 44, y, 9, sans, muted)
      y -= 11
    }
    link(r.url, [44, y + 7, 568, top])
    y -= 5
  }
  if (y < 44) throw Error('Fact sheet needs a shorter editorial summary')
  page.node.set(PDFName.of('Annots'), doc.context.obj(links))
  rule(48)
  write(
    'Educational and civic information only. This is not medical or legal advice.',
    44,
    30,
    9,
    bold,
    muted,
  )
  write('1 / 1', 546, 30, 9, sans, muted)
  return doc.save()
}
