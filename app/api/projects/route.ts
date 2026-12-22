import { NextResponse } from 'next/server'
import type { StageDefinition } from '@/entities/workflow'
import { createProject, listProjects } from '@/entities/workflow/index.server'

export async function GET() {
  const data = listProjects()
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      id?: string
      name?: string
      description?: string
      repoPath?: string
      defaultBranch?: string
      stages?: StageDefinition[]
    }
    if (!body?.id || typeof body.id !== 'string') {
      return NextResponse.json(
        { error: 'Project id (slug) is required.' },
        { status: 400 },
      )
    }
    const project = createProject({
      id: body.id,
      name: body.name,
      description: body.description,
      repoPath: body.repoPath,
      defaultBranch: body.defaultBranch,
      stages: Array.isArray(body.stages) ? body.stages : undefined,
    })
    return NextResponse.json({ project }, { status: 201 })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Failed to create project.'
    const status = message.includes('already exists') ? 409 : 400
    return NextResponse.json({ error: message }, { status })
  }
}
