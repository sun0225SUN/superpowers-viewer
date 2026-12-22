export type RunStatus =
  | 'queued'
  | 'running'
  | 'pass'
  | 'fail'
  | 'blocked'
  | 'canceled'
export type StepStatus =
  | 'pending'
  | 'running'
  | 'pass'
  | 'fail'
  | 'blocked'
  | 'skipped'
export type WorkspaceSource = 'local' | 'demo'

export interface StageDefinition {
  key: string
  label: string
  order?: number
  description?: string
}

export interface ProjectConfig {
  id: string
  name: string
  description?: string
  repoPath?: string
  defaultBranch?: string
  stages?: StageDefinition[]
}

export interface WorkspaceProject extends ProjectConfig {
  /** Unique route key: "demo:<slug>" or "<slug>" */
  projectKey: string
  source: WorkspaceSource
  runCount: number
  latestRunStatus: RunStatus | null
  latestRunAt: string | null
}

export interface WorkflowArtifactRef {
  name: string
  path: string
  kind: 'markdown' | 'diff' | 'text'
}

export interface WorkflowStep {
  id: string
  stage: string
  stageLabel?: string
  title: string
  tool?: string
  status: StepStatus
  startedAt?: string | null
  endedAt?: string | null
  durationMs?: number | null
  exitCode?: number | null
  commitRange?: string | null
  summary?: string | null
  logFile?: string | null
  artifacts: WorkflowArtifactRef[]
}

export interface PipelineStageNode {
  key: string
  label: string
  description?: string
  status: StepStatus
  stepIds: string[]
  tools: string[]
  durationMs: number | null
  passedCount: number
  totalCount: number
}

export interface WorkflowRunSummary {
  id: string
  projectKey: string
  projectId: string
  projectName: string
  source: WorkspaceSource
  title: string
  branch?: string | null
  worktree?: string | null
  repoPath?: string | null
  commitRange?: string | null
  trigger?: string | null
  actor?: string | null
  status: RunStatus
  startedAt?: string | null
  endedAt?: string | null
  durationMs: number | null
  summary?: string | null
  tags: string[]
  stepCount: number
  passedStepCount: number
  failedStepCount: number
  runningStepCount: number
  blockedStepCount: number
  updatedAt: string
}

export interface WorkflowRun extends WorkflowRunSummary {
  stages: PipelineStageNode[]
  steps: WorkflowStep[]
}

export interface StepLogPayload {
  projectKey: string
  runId: string
  stepId: string
  logFile: string
  lines: string[]
  totalLines: number
  offset: number
  truncated: boolean
  byteSize: number
}

export interface ArtifactPayload {
  projectKey: string
  runId: string
  path: string
  name: string
  kind: 'markdown' | 'diff' | 'text'
  content: string
  truncated: boolean
  byteSize: number
}

export interface ProjectsResponse {
  workspaceDir: string
  projects: WorkspaceProject[]
}

export interface RunsResponse {
  runs: WorkflowRunSummary[]
}
