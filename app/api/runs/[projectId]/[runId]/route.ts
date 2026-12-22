import { NextResponse } from 'next/server'
import { getRunDetail } from '@/entities/workflow/index.server'

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; runId: string }> },
) {
  const { projectId, runId } = await context.params
  const run = getRunDetail(
    decodeURIComponent(projectId),
    decodeURIComponent(runId),
  )
  if (!run) {
    return NextResponse.json({ error: 'Run not found' }, { status: 404 })
  }
  return NextResponse.json(run, { headers: { 'Cache-Control': 'no-store' } })
}
