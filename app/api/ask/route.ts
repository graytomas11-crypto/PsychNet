import { answer } from '@/lib/rag/answer'
import { z } from 'zod'
const schema = z.object({ question: z.string().trim().min(1).max(480) }).strict()
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success)
    return Response.json({ error: 'Enter a question of up to 480 characters.' }, { status: 400 })
  return Response.json(await answer(parsed.data.question), { headers: { 'Cache-Control': 'no-store' } })
}
