import { NextResponse } from 'next/server'
import type { RunStatus, WorkspaceSource } from '@/entities/workflow'
import { listRuns } from '@/entities/workflow/index.server'

const VALID_STATUSES = new Set([
  'all',
  'queued',
  'running',
  'pass',
  'fail',
  'blocked',
  'canceled',
])
const VALID_SOURCES = new Set(['all', 'local', 'demo'])

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const projectKey = searchParams.get('project')
  const rawStatus = searchParams.get('status') ?? 'all'
  const rawSource = searchParams.get('source') ?? 'all'
  const q = searchParams.get('q')

  const status = VALID_STATUSES.has(rawStatus)
    ? (rawStatus as RunStatus | 'all')
    : 'all'
  const source = VALID_SOURCES.has(rawSource)
    ? (rawSource as WorkspaceSource | 'all')
    : 'all'

  const runs = listRuns({ projectKey, status, source, q })
  return NextResponse.json(
    { runs },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
