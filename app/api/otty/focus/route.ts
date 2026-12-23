import { focusOtty } from '@/entities/workflow/index.server'

export function POST(request: Request) {
  return focusOtty(request)
}
