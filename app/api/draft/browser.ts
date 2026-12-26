import { createDraft, draftSchema } from '../../../lib/civic/draft'

export async function prepare(request: Request, localNote?: string) {
  const parsed = draftSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return Response.json(
      { error: 'Check the office name, district, topic and format.' },
      { status: 400 },
    )
  }
  const result = await createDraft(parsed.data, localNote)
  if (!result)
    return Response.json(
      { error: 'Please use only public office details for a civic request.' },
      { status: 400 },
    )
  return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
}
