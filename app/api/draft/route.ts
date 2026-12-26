import { prepare } from './browser'

export async function POST(request: Request) {
  return prepare(request)
}
