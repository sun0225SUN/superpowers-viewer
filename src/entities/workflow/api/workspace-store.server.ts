import fs from 'node:fs'
import path from 'node:path'
import { parseProjectConfig, parseStatusJson } from '../lib/parsers'
import { isValidSlug, resolveSafePath } from '../lib/path-safety'
import type {
  ArtifactPayload,
  ProjectConfig,
  RunStatus,
  StageDefinition,
  StepLogPayload,
  WorkflowRun,
  WorkflowRunSummary,
  WorkspaceProject,
  WorkspaceSource,
} from '../model/types'

const MAX_READ_BYTES = 512 * 1024
const DEMO_PREFIX = 'demo:'

export function getWorkspaceDir(): string {
  const override =
    process.env.FLOW_VIEWER_WORKSPACE ?? process.env.SP_VIEWER_WORKSPACE
  if (override?.trim()) {
    return path.resolve(override.trim())
  }
  return path.resolve(process.cwd(), 'workspace')
}

export function getDemoWorkspaceDir(): string {
  return path.resolve(process.cwd(), 'examples', 'demo-workspace')
}

function getProjectsRoot(source: WorkspaceSource): string {
  const base = source === 'demo' ? getDemoWorkspaceDir() : getWorkspaceDir()
  return path.join(base, 'projects')
}

export function parseProjectKey(
  projectKey: string,
): { source: WorkspaceSource; slug: string } | null {
  if (projectKey.startsWith(DEMO_PREFIX)) {
    const slug = projectKey.slice(DEMO_PREFIX.length)
    return isValidSlug(slug) ? { source: 'demo', slug } : null
  }
  return isValidSlug(projectKey) ? { source: 'local', slug: projectKey } : null
}

function makeProjectKey(source: WorkspaceSource, slug: string): string {
  return source === 'demo' ? `${DEMO_PREFIX}${slug}` : slug
}

function readProjectConfigFromDir(
  projectDir: string,
  slug: string,
): ProjectConfig {
  const configPath = path.join(projectDir, 'project.json')
  if (!fs.existsSync(configPath)) {
    return { id: slug, name: slug }
  }
  try {
    const raw = fs.readFileSync(configPath, 'utf8')
    return parseProjectConfig(raw, slug)
  } catch {
    return { id: slug, name: slug }
  }
}

function scanRunsInProjectDir(
  projectDir: string,
  projectKey: string,
  project: ProjectConfig,
  source: WorkspaceSource,
): WorkflowRun[] {
  const runsDir = path.join(projectDir, 'runs')
  if (!fs.existsSync(runsDir)) return []

  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(runsDir, { withFileTypes: true })
  } catch {
    return []
  }

  const runs: WorkflowRun[] = []
  for (const entry of entries) {
    if (!entry.isDirectory() || !isValidSlug(entry.name)) continue
    const statusPath = path.join(runsDir, entry.name, 'status.json')
    if (!fs.existsSync(statusPath)) continue
    try {
      const stat = fs.statSync(statusPath)
      const raw = fs.readFileSync(statusPath, 'utf8')
      const run = parseStatusJson(raw, {
        projectKey,
        project,
        source,
        runId: entry.name,
        mtimeIso: stat.mtime.toISOString(),
      })
      runs.push(run)
    } catch {
      // Skip unreadable entries safely
    }
  }

  runs.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
  return runs
}

function scanSourceProjects(source: WorkspaceSource): {
  projects: WorkspaceProject[]
  runs: WorkflowRun[]
} {
  const projectsRoot = getProjectsRoot(source)
  if (!fs.existsSync(projectsRoot)) {
    return { projects: [], runs: [] }
  }

  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(projectsRoot, { withFileTypes: true })
  } catch {
    return { projects: [], runs: [] }
  }

  const projects: WorkspaceProject[] = []
  const allRuns: WorkflowRun[] = []

  for (const entry of entries) {
    if (!entry.isDirectory() || !isValidSlug(entry.name)) continue
    const slug = entry.name
    const projectDir = path.join(projectsRoot, slug)
    const projectKey = makeProjectKey(source, slug)
    const config = readProjectConfigFromDir(projectDir, slug)
    const runs = scanRunsInProjectDir(projectDir, projectKey, config, source)

    allRuns.push(...runs)
    projects.push({
      ...config,
      id: slug,
      projectKey,
      source,
      runCount: runs.length,
      latestRunStatus: runs[0]?.status ?? null,
      ...(runs[0]?.serving ? { latestRunServing: true } : {}),
      latestRunAt: runs[0]?.updatedAt ?? null,
    })
  }

  projects.sort((a, b) => {
    const ta = a.latestRunAt ? Date.parse(a.latestRunAt) : 0
    const tb = b.latestRunAt ? Date.parse(b.latestRunAt) : 0
    if (tb !== ta) return tb - ta
    return a.name.localeCompare(b.name)
  })

  return { projects, runs: allRuns }
}

export function listProjects(): {
  workspaceDir: string
  projects: WorkspaceProject[]
} {
  const local = scanSourceProjects('local')
  const demo = scanSourceProjects('demo')
  return {
    workspaceDir: getWorkspaceDir(),
    projects: [...local.projects, ...demo.projects],
  }
}

export interface CreateProjectInput {
  id: string
  name?: string
  description?: string
  repoPath?: string
  defaultBranch?: string
  stages?: StageDefinition[]
}

export function createProject(input: CreateProjectInput): WorkspaceProject {
  const slug = input.id.trim()
  if (!isValidSlug(slug)) {
    throw new Error(
      'Invalid project slug. Use letters, numbers, hyphens, underscores, or dots.',
    )
  }

  const projectsRoot = getProjectsRoot('local')
  const projectDir = resolveSafePath(projectsRoot, slug)
  if (!projectDir) {
    throw new Error('Invalid project path.')
  }

  const configPath = path.join(projectDir, 'project.json')
  if (fs.existsSync(configPath)) {
    throw new Error(`Project "${slug}" already exists.`)
  }

  fs.mkdirSync(path.join(projectDir, 'runs'), { recursive: true })

  const config: ProjectConfig = {
    id: slug,
    name: input.name?.trim() || slug,
    ...(input.description?.trim()
      ? { description: input.description.trim() }
      : {}),
    ...(input.repoPath?.trim() ? { repoPath: input.repoPath.trim() } : {}),
    ...(input.defaultBranch?.trim()
      ? { defaultBranch: input.defaultBranch.trim() }
      : {}),
    ...(input.stages && input.stages.length > 0
      ? { stages: input.stages }
      : {}),
  }

  const tmpPath = path.join(
    projectDir,
    `.project.json.${process.pid}.${Date.now()}.tmp`,
  )
  fs.writeFileSync(tmpPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8')
  fs.renameSync(tmpPath, configPath)

  return {
    ...config,
    projectKey: slug,
    source: 'local',
    runCount: 0,
    latestRunStatus: null,
    latestRunAt: null,
  }
}

export interface ListRunsFilter {
  projectKey?: string | null
  status?: RunStatus | 'all' | null
  source?: WorkspaceSource | 'all' | null
  q?: string | null
}

function toSummary(run: WorkflowRun): WorkflowRunSummary {
  const { stages: _stages, steps: _steps, ...summary } = run
  return summary
}

export function listRuns(filter: ListRunsFilter = {}): WorkflowRunSummary[] {
  const includeLocal =
    !filter.source || filter.source === 'all' || filter.source === 'local'
  const includeDemo =
    !filter.source || filter.source === 'all' || filter.source === 'demo'

  const allRuns: WorkflowRun[] = []
  if (includeLocal) allRuns.push(...scanSourceProjects('local').runs)
  if (includeDemo) allRuns.push(...scanSourceProjects('demo').runs)

  const query = filter.q?.trim().toLowerCase() ?? ''

  return allRuns
    .filter((run) => {
      if (
        filter.projectKey &&
        filter.projectKey !== 'all' &&
        run.projectKey !== filter.projectKey
      ) {
        return false
      }
      if (
        filter.status &&
        filter.status !== 'all' &&
        run.status !== filter.status
      ) {
        return false
      }
      if (query) {
        const haystack = [
          run.id,
          run.title,
          run.projectName,
          run.projectId,
          run.branch ?? '',
          run.summary ?? '',
          run.actor ?? '',
          ...run.tags,
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(query)) return false
      }
      return true
    })
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .map(toSummary)
}

function resolveRunDir(
  projectKey: string,
  runId: string,
): {
  source: WorkspaceSource
  slug: string
  projectDir: string
  runDir: string
} | null {
  const parsedKey = parseProjectKey(projectKey)
  if (!parsedKey || !isValidSlug(runId)) return null
  const projectsRoot = getProjectsRoot(parsedKey.source)
  const projectDir = resolveSafePath(projectsRoot, parsedKey.slug)
  if (!projectDir) return null
  const runDir = resolveSafePath(path.join(projectDir, 'runs'), runId)
  if (!runDir) return null
  return { source: parsedKey.source, slug: parsedKey.slug, projectDir, runDir }
}

export function getRunDetail(
  projectKey: string,
  runId: string,
): WorkflowRun | null {
  const resolved = resolveRunDir(projectKey, runId)
  if (!resolved) return null
  const statusPath = path.join(resolved.runDir, 'status.json')
  if (!fs.existsSync(statusPath)) return null

  try {
    const stat = fs.statSync(statusPath)
    const raw = fs.readFileSync(statusPath, 'utf8')
    const project = readProjectConfigFromDir(resolved.projectDir, resolved.slug)
    return parseStatusJson(raw, {
      projectKey,
      project,
      source: resolved.source,
      runId,
      mtimeIso: stat.mtime.toISOString(),
    })
  } catch {
    return null
  }
}

function readCappedFile(filePath: string): {
  content: string
  truncated: boolean
  byteSize: number
} {
  const stat = fs.statSync(filePath)
  const byteSize = stat.size
  if (byteSize <= MAX_READ_BYTES) {
    return {
      content: fs.readFileSync(filePath, 'utf8'),
      truncated: false,
      byteSize,
    }
  }
  const fd = fs.openSync(filePath, 'r')
  try {
    const buf = Buffer.alloc(MAX_READ_BYTES)
    const bytesRead = fs.readSync(
      fd,
      buf,
      0,
      MAX_READ_BYTES,
      Math.max(0, byteSize - MAX_READ_BYTES),
    )
    return {
      content: buf.subarray(0, bytesRead).toString('utf8'),
      truncated: true,
      byteSize,
    }
  } finally {
    fs.closeSync(fd)
  }
}

export function readStepLog(
  projectKey: string,
  runId: string,
  stepId: string,
  opts?: { offset?: number; limit?: number },
): StepLogPayload | null {
  const resolved = resolveRunDir(projectKey, runId)
  if (!resolved) return null
  const run = getRunDetail(projectKey, runId)
  if (!run) return null

  const step = run.steps.find((s) => s.id === stepId)
  if (!step) return null

  const relativeLog = step.logFile ?? `steps/${step.id}.log`
  const logPath = resolveSafePath(resolved.runDir, relativeLog)
  if (!logPath || !fs.existsSync(logPath)) {
    return {
      projectKey,
      runId,
      stepId,
      logFile: relativeLog,
      lines: [],
      totalLines: 0,
      offset: 0,
      truncated: false,
      byteSize: 0,
    }
  }

  const { content, truncated, byteSize } = readCappedFile(logPath)
  const allLines =
    content.length === 0 ? [] : content.replace(/\r\n/g, '\n').split('\n')
  // Remove trailing empty line caused by final newline
  if (allLines.length > 0 && allLines.at(-1) === '') {
    allLines.pop()
  }

  const offset = Math.max(0, opts?.offset ?? 0)
  const limit = opts?.limit && opts.limit > 0 ? opts.limit : allLines.length
  const lines = allLines.slice(offset, offset + limit)

  return {
    projectKey,
    runId,
    stepId,
    logFile: relativeLog,
    lines,
    totalLines: allLines.length,
    offset,
    truncated,
    byteSize,
  }
}

export function readArtifact(
  projectKey: string,
  runId: string,
  relativePath: string,
): ArtifactPayload | { error: 'invalid_path' } | null {
  const resolved = resolveRunDir(projectKey, runId)
  if (!resolved) return { error: 'invalid_path' }

  const targetPath = resolveSafePath(resolved.runDir, relativePath)
  if (!targetPath) return { error: 'invalid_path' }
  if (!fs.existsSync(targetPath)) return null

  const stat = fs.statSync(targetPath)
  if (!stat.isFile()) return null

  const { content, truncated, byteSize } = readCappedFile(targetPath)
  const lower = relativePath.toLowerCase()
  const kind: 'markdown' | 'diff' | 'text' =
    lower.endsWith('.md') || lower.endsWith('.mdx')
      ? 'markdown'
      : lower.endsWith('.diff') || lower.endsWith('.patch')
        ? 'diff'
        : 'text'

  return {
    projectKey,
    runId,
    path: relativePath,
    name: relativePath.split('/').pop() ?? relativePath,
    kind,
    content,
    truncated,
    byteSize,
  }
}
