import { NextResponse } from 'next/server'
import { readStepLog } from '@/entities/workflow/index.server'

export async function GET(
  request: Request,
  context: {
    params: Promise<{ projectId: string; runId: string; stepId: string }>
  },
) {
  const { projectId, runId, stepId } = await context.params
  const { searchParams } = new URL(request.url)
  const offset = Number.parseInt(searchParams.get('offset') ?? '0', 10)
  const limit = Number.parseInt(searchParams.get('limit') ?? '0', 10)

  const payload = readStepLog(
    decodeURIComponent(projectId),
    decodeURIComponent(runId),
    decodeURIComponent(stepId),
    {
      offset: Number.isNaN(offset) ? 0 : offset,
      limit: Number.isNaN(limit) ? 0 : limit,
    },
  )

  if (!payload) {
    return NextResponse.json({ error: 'Step log not found' }, { status: 404 })
  }
  return NextResponse.json(payload, {
    headers: { 'Cache-Control': 'no-store' },
  })
}
