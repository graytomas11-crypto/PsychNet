import { briefData, makeBrief } from '@/lib/brief'
export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const data = briefData(id)
  if (!data) return new Response('Unknown profile', { status: 404 })
  return new Response(Uint8Array.from(await makeBrief(data)), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="PsychNet-' + id + '.pdf"',
    },
  })
}
