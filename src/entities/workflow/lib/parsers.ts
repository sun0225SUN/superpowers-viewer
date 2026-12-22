import { computeDurationMs } from '@/shared/lib/format'
import type {
  PipelineStageNode,
  ProjectConfig,
  RunStatus,
  StageDefinition,
  StepStatus,
  WorkflowArtifactRef,
  WorkflowRun,
  WorkflowStep,
  WorkspaceSource,
} from '../model/types'

const VALID_RUN_STATUSES = new Set<RunStatus>([
  'queued',
  'running',
  'pass',
  'fail',
  'blocked',
  'canceled',
])

const VALID_STEP_STATUSES = new Set<StepStatus>([
  'pending',
  'running',
  'pass',
  'fail',
  'blocked',
  'skipped',
])

export const DEFAULT_STAGE_LABELS: Record<string, string> = {
  design: 'Design',
  plan: 'Plan',
  worktree: 'Worktree',
  execute: 'Execute',
  review: 'Review',
  verify: 'Verify',
  finish: 'Finish',
  triage: 'Triage',
  'spec-check': 'Spec Check',
  e2e: 'E2E',
  accept: 'Accept',
  ship: 'Ship',
  distill: 'Distill',
  custom: 'Custom',
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : undefined
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function inferArtifactKind(filePath: string): 'markdown' | 'diff' | 'text' {
  const lower = filePath.toLowerCase()
  if (lower.endsWith('.md') || lower.endsWith('.mdx')) return 'markdown'
  if (lower.endsWith('.diff') || lower.endsWith('.patch')) return 'diff'
  return 'text'
}

export function parseStageDefinitions(raw: unknown): StageDefinition[] {
  if (!Array.isArray(raw)) return []
  const result: StageDefinition[] = []
  for (const item of raw) {
    const rec = asRecord(item)
    if (!rec) continue
    const key = asString(rec.key)
    if (!key) continue
    result.push({
      key,
      label: asString(rec.label) ?? DEFAULT_STAGE_LABELS[key] ?? key,
      order: asNumber(rec.order),
      description: asString(rec.description),
    })
  }
  return result
}

export function parseProjectConfig(
  raw: string,
  fallbackSlug: string,
): ProjectConfig {
  try {
    const parsed = asRecord(JSON.parse(raw))
    if (!parsed) {
      return { id: fallbackSlug, name: fallbackSlug }
    }
    const id = asString(parsed.id) ?? fallbackSlug
    const name = asString(parsed.name) ?? id
    return {
      id,
      name,
      description: asString(parsed.description),
      repoPath: asString(parsed.repoPath),
      defaultBranch: asString(parsed.defaultBranch),
      stages: parseStageDefinitions(parsed.stages),
    }
  } catch {
    return { id: fallbackSlug, name: fallbackSlug }
  }
}

function parseArtifacts(raw: unknown): WorkflowArtifactRef[] {
  if (!Array.isArray(raw)) return []
  const artifacts: WorkflowArtifactRef[] = []
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      const p = item.trim()
      const name = p.split('/').pop() ?? p
      artifacts.push({ name, path: p, kind: inferArtifactKind(p) })
      continue
    }
    const rec = asRecord(item)
    if (!rec) continue
    const p = asString(rec.path)
    if (!p) continue
    const name = asString(rec.name) ?? p.split('/').pop() ?? p
    const kind =
      rec.kind === 'markdown' || rec.kind === 'diff' || rec.kind === 'text'
        ? rec.kind
        : inferArtifactKind(p)
    artifacts.push({ name, path: p, kind })
  }
  return artifacts
}

function parseStep(raw: unknown, index: number): WorkflowStep | null {
  const rec = asRecord(raw)
  if (!rec) return null
  const id = asString(rec.id) ?? `step-${index + 1}`
  const stage = asString(rec.stage) ?? 'custom'
  const rawStatus = asString(rec.status)
  const status: StepStatus =
    rawStatus && VALID_STEP_STATUSES.has(rawStatus as StepStatus)
      ? (rawStatus as StepStatus)
      : 'pending'
  const startedAt = asString(rec.startedAt) ?? null
  const endedAt = asString(rec.endedAt) ?? null
  const durationMs = computeDurationMs(
    startedAt,
    endedAt,
    asNumber(rec.durationMs) ?? null,
  )

  return {
    id,
    stage,
    stageLabel: asString(rec.stageLabel),
    title: asString(rec.title) ?? id,
    tool: asString(rec.tool),
    status,
    startedAt,
    endedAt,
    durationMs,
    exitCode: asNumber(rec.exitCode) ?? null,
    commitRange: asString(rec.commitRange) ?? null,
    summary: asString(rec.summary) ?? null,
    logFile: asString(rec.logFile) ?? null,
    artifacts: parseArtifacts(rec.artifacts),
  }
}

function deriveRunStatus(steps: WorkflowStep[]): RunStatus {
  if (steps.length === 0) return 'queued'
  if (steps.some((s) => s.status === 'fail')) return 'fail'
  if (steps.some((s) => s.status === 'blocked')) return 'blocked'
  if (steps.some((s) => s.status === 'running')) return 'running'
  if (steps.every((s) => s.status === 'pass' || s.status === 'skipped'))
    return 'pass'
  return 'queued'
}

function aggregateStageStatus(steps: WorkflowStep[]): StepStatus {
  if (steps.length === 0) return 'pending'
  if (steps.some((s) => s.status === 'fail')) return 'fail'
  if (steps.some((s) => s.status === 'blocked')) return 'blocked'
  if (steps.some((s) => s.status === 'running')) return 'running'
  if (steps.every((s) => s.status === 'skipped')) return 'skipped'
  if (steps.every((s) => s.status === 'pass' || s.status === 'skipped'))
    return 'pass'
  return 'pending'
}

export function buildPipelineStages(
  steps: WorkflowStep[],
  runStageDefs: StageDefinition[] = [],
  projectStageDefs: StageDefinition[] = [],
): PipelineStageNode[] {
  const defMap = new Map<string, StageDefinition>()
  for (const def of projectStageDefs) {
    defMap.set(def.key, def)
  }
  for (const def of runStageDefs) {
    defMap.set(def.key, def)
  }

  // Group steps by stage key preserving first appearance order
  const grouped = new Map<string, WorkflowStep[]>()
  for (const step of steps) {
    const list = grouped.get(step.stage) ?? []
    list.push(step)
    grouped.set(step.stage, list)
  }

  // Determine ordered keys: explicitly ordered definitions first (if they have steps or are defined on run),
  // followed by any dynamic stage keys found in steps.
  const orderedKeys: string[] = []
  const seen = new Set<string>()

  const sortedDefs = [...defMap.values()].sort((a, b) => {
    const oa = a.order ?? Number.MAX_SAFE_INTEGER
    const ob = b.order ?? Number.MAX_SAFE_INTEGER
    return oa - ob
  })

  for (const def of sortedDefs) {
    // Include project stage if it has steps, or if it was explicitly declared on the run
    const declaredOnRun = runStageDefs.some((r) => r.key === def.key)
    if (grouped.has(def.key) || declaredOnRun) {
      orderedKeys.push(def.key)
      seen.add(def.key)
    }
  }

  for (const key of grouped.keys()) {
    if (!seen.has(key)) {
      orderedKeys.push(key)
      seen.add(key)
    }
  }

  return orderedKeys.map((key) => {
    const stageSteps = grouped.get(key) ?? []
    const def = defMap.get(key)
    const stepLabel = stageSteps.find((s) => s.stageLabel)?.stageLabel
    const label = def?.label ?? stepLabel ?? DEFAULT_STAGE_LABELS[key] ?? key
    const tools = [
      ...new Set(
        stageSteps.map((s) => s.tool).filter((t): t is string => Boolean(t)),
      ),
    ]
    const durations = stageSteps
      .map((s) => s.durationMs)
      .filter((d): d is number => typeof d === 'number' && Number.isFinite(d))
    const totalDuration =
      durations.length > 0 ? durations.reduce((sum, d) => sum + d, 0) : null

    return {
      key,
      label,
      description: def?.description,
      status: aggregateStageStatus(stageSteps),
      stepIds: stageSteps.map((s) => s.id),
      tools,
      durationMs: totalDuration,
      passedCount: stageSteps.filter((s) => s.status === 'pass').length,
      totalCount: stageSteps.length,
    }
  })
}

export interface ParseStatusContext {
  projectKey: string
  project: ProjectConfig
  source: WorkspaceSource
  runId: string
  mtimeIso: string
}

export function parseStatusJson(
  raw: string,
  ctx: ParseStatusContext,
): WorkflowRun {
  let parsed: Record<string, unknown> | null = null
  try {
    parsed = asRecord(JSON.parse(raw))
  } catch {
    parsed = null
  }

  if (!parsed) {
    return {
      id: ctx.runId,
      projectKey: ctx.projectKey,
      projectId: ctx.project.id,
      projectName: ctx.project.name,
      source: ctx.source,
      title: ctx.runId,
      status: 'fail',
      durationMs: null,
      summary: 'Malformed status.json — unable to parse run metadata.',
      tags: ['invalid-json'],
      stepCount: 0,
      passedStepCount: 0,
      failedStepCount: 0,
      runningStepCount: 0,
      blockedStepCount: 0,
      updatedAt: ctx.mtimeIso,
      stages: [],
      steps: [],
    }
  }

  const rawSteps = Array.isArray(parsed.steps) ? parsed.steps : []
  const steps = rawSteps
    .map((item, idx) => parseStep(item, idx))
    .filter((s): s is WorkflowStep => s !== null)

  const rawStatus = asString(parsed.status)
  const status: RunStatus =
    rawStatus && VALID_RUN_STATUSES.has(rawStatus as RunStatus)
      ? (rawStatus as RunStatus)
      : deriveRunStatus(steps)

  const startedAt = asString(parsed.startedAt) ?? steps[0]?.startedAt ?? null
  const endedAt =
    asString(parsed.endedAt) ??
    (status === 'running' || status === 'queued'
      ? null
      : (steps.at(-1)?.endedAt ?? null))
  const durationMs = computeDurationMs(
    startedAt,
    endedAt,
    asNumber(parsed.durationMs) ?? null,
  )

  const runStageDefs = parseStageDefinitions(parsed.stages)
  const stages = buildPipelineStages(
    steps,
    runStageDefs,
    ctx.project.stages ?? [],
  )
  const tags = Array.isArray(parsed.tags)
    ? parsed.tags.filter(
        (t): t is string => typeof t === 'string' && t.trim().length > 0,
      )
    : []

  return {
    id: asString(parsed.id) ?? ctx.runId,
    projectKey: ctx.projectKey,
    projectId: ctx.project.id,
    projectName: ctx.project.name,
    source: ctx.source,
    title: asString(parsed.title) ?? ctx.runId,
    branch: asString(parsed.branch) ?? ctx.project.defaultBranch ?? null,
    worktree: asString(parsed.worktree) ?? null,
    repoPath: asString(parsed.repoPath) ?? ctx.project.repoPath ?? null,
    commitRange: asString(parsed.commitRange) ?? null,
    trigger: asString(parsed.trigger) ?? null,
    actor: asString(parsed.actor) ?? null,
    status,
    startedAt,
    endedAt,
    durationMs,
    summary: asString(parsed.summary) ?? null,
    tags,
    stepCount: steps.length,
    passedStepCount: steps.filter((s) => s.status === 'pass').length,
    failedStepCount: steps.filter((s) => s.status === 'fail').length,
    runningStepCount: steps.filter((s) => s.status === 'running').length,
    blockedStepCount: steps.filter((s) => s.status === 'blocked').length,
    updatedAt: endedAt ?? startedAt ?? ctx.mtimeIso,
    stages,
    steps,
  }
}
