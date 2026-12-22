import type {
  ArtifactPayload,
  ProjectsResponse,
  RunStatus,
  RunsResponse,
  StageDefinition,
  StepLogPayload,
  WorkflowRun,
  WorkspaceProject,
  WorkspaceSource,
} from '../model/types'

export async function fetchProjects(): Promise<ProjectsResponse> {
  const res = await fetch('/api/projects', { cache: 'no-store' })
  if (!res.ok) throw new Error(`Failed to load projects (${res.status})`)
  return (await res.json()) as ProjectsResponse
}

export async function createProjectRequest(payload: {
  id: string
  name?: string
  description?: string
  repoPath?: string
  defaultBranch?: string
  stages?: StageDefinition[]
}): Promise<WorkspaceProject> {
  const res = await fetch('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = (await res.json()) as {
    project?: WorkspaceProject
    error?: string
  }
  if (!res.ok || !data.project) {
    throw new Error(data.error ?? `Failed to create project (${res.status})`)
  }
  return data.project
}

export async function fetchRuns(params: {
  project?: string
  status?: RunStatus | 'all'
  source?: WorkspaceSource | 'all'
  q?: string
}): Promise<RunsResponse> {
  const search = new URLSearchParams()
  if (params.project && params.project !== 'all')
    search.set('project', params.project)
  if (params.status && params.status !== 'all')
    search.set('status', params.status)
  if (params.source && params.source !== 'all')
    search.set('source', params.source)
  if (params.q?.trim()) search.set('q', params.q.trim())

  const qs = search.toString()
  const res = await fetch(`/api/runs${qs ? `?${qs}` : ''}`, {
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`Failed to load runs (${res.status})`)
  return (await res.json()) as RunsResponse
}

export async function fetchRunDetail(
  projectKey: string,
  runId: string,
): Promise<WorkflowRun> {
  const res = await fetch(
    `/api/runs/${encodeURIComponent(projectKey)}/${encodeURIComponent(runId)}`,
    { cache: 'no-store' },
  )
  if (!res.ok) throw new Error(`Failed to load run (${res.status})`)
  return (await res.json()) as WorkflowRun
}

export async function fetchStepLog(
  projectKey: string,
  runId: string,
  stepId: string,
): Promise<StepLogPayload> {
  const res = await fetch(
    `/api/runs/${encodeURIComponent(projectKey)}/${encodeURIComponent(runId)}/logs/${encodeURIComponent(stepId)}`,
    { cache: 'no-store' },
  )
  if (!res.ok) throw new Error(`Failed to load step log (${res.status})`)
  return (await res.json()) as StepLogPayload
}

export async function fetchArtifact(
  projectKey: string,
  runId: string,
  artifactPath: string,
): Promise<ArtifactPayload> {
  const search = new URLSearchParams({
    project: projectKey,
    run: runId,
    path: artifactPath,
  })
  const res = await fetch(`/api/artifacts?${search.toString()}`, {
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`Failed to load artifact (${res.status})`)
  return (await res.json()) as ArtifactPayload
}
