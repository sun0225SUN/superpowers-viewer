import { streamOtty } from '@/entities/workflow/index.server'

export function GET(request: Request) {
  return streamOtty(request)
}
