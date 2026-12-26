import { readBill } from '@/lib/bills'
import { z } from 'zod'
const schema = z
  .object({
    text: z.string().trim().min(15).max(16000),
    id: z
      .string()
      .regex(/^[1-9]\d{0,9}$/)
      .optional(),
  })
  .strict()
export async function POST(req: Request) {
  const data = schema.safeParse(await req.json().catch(() => null))
  if (!data.success)
    return Response.json(
      { error: 'Enter 15–16,000 characters of bill text and, optionally, a numeric LegiScan bill ID.' },
      { status: 400 },
    )
  const result = await readBill(data.data.text, data.data.id)
  return Response.json(result, {
    status: 'error' in result ? 422 : 200,
    headers: { 'Cache-Control': 'no-store' },
  })
}
