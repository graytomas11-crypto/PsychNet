import { lookupRepresentatives } from '../../../lib/civic/representatives'

export async function POST(request: Request) {
  const input = await request.json().catch(() => null)
  const lookup = await lookupRepresentatives(input?.zip)
  if (!lookup)
    return Response.json(
      { error: 'Enter a five-digit ZIP code from a US state or DC.' },
      { status: 400 },
    )
  return Response.json(lookup, { headers: { 'Cache-Control': 'private, no-store' } })
}
