import { NextResponse } from 'next/server'
import { readArtifact } from '@/entities/workflow/index.server'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const project = searchParams.get('project')
  const run = searchParams.get('run')
  const artifactPath = searchParams.get('path')

  if (!project || !run || !artifactPath) {
    return NextResponse.json(
      { error: 'Missing required query parameters: project, run, path' },
      { status: 400 },
    )
  }

  const result = readArtifact(project, run, artifactPath)
  if (!result) {
    return NextResponse.json({ error: 'Artifact not found' }, { status: 404 })
  }
  if ('error' in result) {
    return NextResponse.json(
      { error: 'Invalid artifact path' },
      { status: 403 },
    )
  }

  return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } })
}
