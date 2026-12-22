#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_WORKSPACE = path.resolve(__dirname, '..', 'workspace')
const SLUG_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/

function isValidSlug(value) {
  if (!value || value === '.' || value === '..') return false
  if (
    value.includes('..') ||
    value.includes('/') ||
    value.includes('\\') ||
    value.includes('\0')
  ) {
    return false
  }
  return SLUG_REGEX.test(value)
}

function resolveSafePath(baseDir, relativePath) {
  if (
    !relativePath ||
    relativePath.includes('\0') ||
    path.isAbsolute(relativePath)
  )
    return null
  const normalized = relativePath.replace(/\\/g, '/')
  if (normalized.split('/').some((seg) => seg === '..')) return null
  const base = path.resolve(baseDir)
  const target = path.resolve(base, normalized)
  const rel = path.relative(base, target)
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null
  return target
}

function atomicWriteJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const tmpPath = `${filePath}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`
  fs.writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  fs.renameSync(tmpPath, filePath)
}

function parseArgs(argv) {
  const [command, ...rest] = argv
  const flags = {}
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i]
    if (!token.startsWith('--')) continue
    const key = token.slice(2)
    const next = rest[i + 1]
    if (next !== undefined && !next.startsWith('--')) {
      flags[key] = next
      i++
    } else {
      flags[key] = 'true'
    }
  }
  return { command, flags }
}

function getWorkspace(flags) {
  const dir =
    flags.workspace ??
    process.env.FLOW_VIEWER_WORKSPACE ??
    process.env.SP_VIEWER_WORKSPACE
  return dir ? path.resolve(dir) : DEFAULT_WORKSPACE
}

function requireSlug(value, label) {
  if (!value || !isValidSlug(value)) {
    throw new Error(`Invalid or missing --${label} (got "${value ?? ''}")`)
  }
  return value
}

function getRunPaths(flags) {
  const workspace = getWorkspace(flags)
  const project = requireSlug(flags.project, 'project')
  const run = requireSlug(flags.run, 'run')
  const projectDir = resolveSafePath(path.join(workspace, 'projects'), project)
  if (!projectDir) throw new Error('Invalid project path')
  const runDir = resolveSafePath(path.join(projectDir, 'runs'), run)
  if (!runDir) throw new Error('Invalid run path')
  return {
    workspace,
    project,
    run,
    projectDir,
    runDir,
    projectJsonPath: path.join(projectDir, 'project.json'),
    statusPath: path.join(runDir, 'status.json'),
    stepsDir: path.join(runDir, 'steps'),
    artifactsDir: path.join(runDir, 'artifacts'),
  }
}

function readJsonIfExists(filePath) {
  if (!fs.existsSync(filePath)) return null
  return JSON.parse(fs.readFileSync(filePath, 'utf8'))
}

function ensureProjectJson(projectJsonPath, slug, flags) {
  if (fs.existsSync(projectJsonPath)) return
  atomicWriteJson(projectJsonPath, {
    id: slug,
    name: flags.name ?? slug,
    ...(flags.description ? { description: flags.description } : {}),
    ...(flags['repo-path'] ? { repoPath: flags['repo-path'] } : {}),
    ...(flags['default-branch']
      ? { defaultBranch: flags['default-branch'] }
      : {}),
  })
}

function readStdinIfPiped() {
  if (process.stdin.isTTY) return ''
  try {
    return fs.readFileSync(0, 'utf8')
  } catch {
    return ''
  }
}

function printHelp() {
  console.log(`sp-log — Record custom pipeline runs into superpowers-viewer/workspace

Commands:
  init-project    --project <slug> [--name "..."] [--repo-path "..."] [--default-branch "..."]
  init            --project <slug> --run <id> --title "..." [--branch ...] [--worktree ...] [--actor ...] [--tags a,b]
  start           --project <slug> --run <id> --step <id> --stage <stage> [--stage-label "..."] --title "..." [--tool ...]
  append          --project <slug> --run <id> --step <id> [--text "..."]   (or pipe stdin)
  finish          --project <slug> --run <id> --step <id> --status pass|fail|blocked|skipped [--exit-code 0] [--summary "..."] [--commit ...]
  attach-artifact --project <slug> --run <id> --step <id> --name <file.md> [--from <path> | --text "..."]
  run-status      --project <slug> --run <id> --status pass|fail|blocked|running|queued|canceled [--summary "..."]

Global options:
  --workspace <dir>   Override workspace directory (default: <repo>/workspace, or FLOW_VIEWER_WORKSPACE)
`)
}

function main() {
  const { command, flags } = parseArgs(process.argv.slice(2))
  if (
    !command ||
    command === 'help' ||
    command === '--help' ||
    command === '-h'
  ) {
    printHelp()
    return
  }

  const now = new Date().toISOString()

  if (command === 'init-project') {
    const workspace = getWorkspace(flags)
    const project = requireSlug(flags.project, 'project')
    const projectDir = resolveSafePath(
      path.join(workspace, 'projects'),
      project,
    )
    if (!projectDir) throw new Error('Invalid project path')
    fs.mkdirSync(path.join(projectDir, 'runs'), { recursive: true })
    const existing =
      readJsonIfExists(path.join(projectDir, 'project.json')) ?? {}
    atomicWriteJson(path.join(projectDir, 'project.json'), {
      ...existing,
      id: project,
      name: flags.name ?? existing.name ?? project,
      ...(flags.description ? { description: flags.description } : {}),
      ...(flags['repo-path'] ? { repoPath: flags['repo-path'] } : {}),
      ...(flags['default-branch']
        ? { defaultBranch: flags['default-branch'] }
        : {}),
    })
    console.log(path.join(projectDir, 'project.json'))
    return
  }

  const paths = getRunPaths(flags)
  ensureProjectJson(paths.projectJsonPath, paths.project, flags)

  if (command === 'init') {
    fs.mkdirSync(paths.stepsDir, { recursive: true })
    fs.mkdirSync(paths.artifactsDir, { recursive: true })
    const existing = readJsonIfExists(paths.statusPath)
    const tags = flags.tags
      ? flags.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : (existing?.tags ?? [])
    const next = {
      id: paths.run,
      title: flags.title ?? existing?.title ?? paths.run,
      ...(flags.branch
        ? { branch: flags.branch }
        : existing?.branch
          ? { branch: existing.branch }
          : {}),
      ...(flags.worktree
        ? { worktree: flags.worktree }
        : existing?.worktree
          ? { worktree: existing.worktree }
          : {}),
      ...(flags['repo-path']
        ? { repoPath: flags['repo-path'] }
        : existing?.repoPath
          ? { repoPath: existing.repoPath }
          : {}),
      ...(flags.actor
        ? { actor: flags.actor }
        : existing?.actor
          ? { actor: existing.actor }
          : {}),
      ...(flags.trigger
        ? { trigger: flags.trigger }
        : existing?.trigger
          ? { trigger: existing.trigger }
          : {}),
      ...(flags.summary
        ? { summary: flags.summary }
        : existing?.summary
          ? { summary: existing.summary }
          : {}),
      status: flags.status ?? existing?.status ?? 'running',
      startedAt: existing?.startedAt ?? now,
      tags,
      steps: existing?.steps ?? [],
    }
    atomicWriteJson(paths.statusPath, next)
    console.log(paths.statusPath)
    return
  }

  const statusDoc = readJsonIfExists(paths.statusPath)
  if (!statusDoc) {
    throw new Error(
      `Run not initialized: ${paths.statusPath}. Run "init" first.`,
    )
  }
  statusDoc.steps = Array.isArray(statusDoc.steps) ? statusDoc.steps : []

  if (command === 'start') {
    const stepId = requireSlug(flags.step, 'step')
    const logFile = `steps/${stepId}.log`
    fs.mkdirSync(paths.stepsDir, { recursive: true })
    const logPath = resolveSafePath(paths.runDir, logFile)
    if (!logPath) throw new Error('Invalid log path')
    if (!fs.existsSync(logPath)) {
      fs.writeFileSync(logPath, '', 'utf8')
    }

    const idx = statusDoc.steps.findIndex((s) => s.id === stepId)
    const stepObj = {
      ...(idx >= 0 ? statusDoc.steps[idx] : {}),
      id: stepId,
      stage: flags.stage ?? statusDoc.steps[idx]?.stage ?? 'execute',
      ...(flags['stage-label'] ? { stageLabel: flags['stage-label'] } : {}),
      title: flags.title ?? statusDoc.steps[idx]?.title ?? stepId,
      ...(flags.tool ? { tool: flags.tool } : {}),
      status: 'running',
      startedAt: now,
      endedAt: null,
      logFile,
    }
    if (idx >= 0) {
      statusDoc.steps[idx] = stepObj
    } else {
      statusDoc.steps.push(stepObj)
    }
    statusDoc.status = 'running'
    atomicWriteJson(paths.statusPath, statusDoc)
    console.log(logPath)
    return
  }

  if (command === 'append') {
    const stepId = requireSlug(flags.step, 'step')
    const step = statusDoc.steps.find((s) => s.id === stepId)
    const logFile = step?.logFile ?? `steps/${stepId}.log`
    const logPath = resolveSafePath(paths.runDir, logFile)
    if (!logPath) throw new Error('Invalid log path')
    fs.mkdirSync(path.dirname(logPath), { recursive: true })

    const rawText = flags.text !== undefined ? flags.text : readStdinIfPiped()
    const line = rawText.endsWith('\n') ? rawText : `${rawText}\n`
    fs.appendFileSync(logPath, line, 'utf8')
    return
  }

  if (command === 'finish') {
    const stepId = requireSlug(flags.step, 'step')
    const idx = statusDoc.steps.findIndex((s) => s.id === stepId)
    if (idx < 0)
      throw new Error(`Step "${stepId}" not found in run "${paths.run}".`)
    const step = statusDoc.steps[idx]
    const nextStatus = flags.status ?? 'pass'
    const startedMs = step.startedAt ? Date.parse(step.startedAt) : Number.NaN
    const durationMs = Number.isNaN(startedMs)
      ? undefined
      : Math.max(0, Date.now() - startedMs)
    const exitCode =
      flags['exit-code'] !== undefined
        ? Number.parseInt(flags['exit-code'], 10)
        : undefined

    statusDoc.steps[idx] = {
      ...step,
      status: nextStatus,
      endedAt: now,
      ...(durationMs !== undefined ? { durationMs } : {}),
      ...(exitCode !== undefined && !Number.isNaN(exitCode)
        ? { exitCode }
        : {}),
      ...(flags.summary ? { summary: flags.summary } : {}),
      ...(flags.commit ? { commitRange: flags.commit } : {}),
    }
    atomicWriteJson(paths.statusPath, statusDoc)
    return
  }

  if (command === 'attach-artifact') {
    const stepId = requireSlug(flags.step, 'step')
    const name = requireSlug(flags.name, 'name')
    const idx = statusDoc.steps.findIndex((s) => s.id === stepId)
    if (idx < 0)
      throw new Error(`Step "${stepId}" not found in run "${paths.run}".`)

    const relativeArtifact = `artifacts/${name}`
    const targetPath = resolveSafePath(paths.runDir, relativeArtifact)
    if (!targetPath) throw new Error('Invalid artifact path')
    fs.mkdirSync(path.dirname(targetPath), { recursive: true })

    if (flags.from) {
      fs.copyFileSync(path.resolve(flags.from), targetPath)
    } else {
      const content = flags.text !== undefined ? flags.text : readStdinIfPiped()
      fs.writeFileSync(targetPath, content, 'utf8')
    }

    const existingArtifacts = Array.isArray(statusDoc.steps[idx].artifacts)
      ? statusDoc.steps[idx].artifacts
      : []
    if (!existingArtifacts.includes(relativeArtifact)) {
      existingArtifacts.push(relativeArtifact)
    }
    statusDoc.steps[idx].artifacts = existingArtifacts
    atomicWriteJson(paths.statusPath, statusDoc)
    console.log(targetPath)
    return
  }

  if (command === 'run-status') {
    statusDoc.status = flags.status ?? statusDoc.status
    if (flags.summary) statusDoc.summary = flags.summary
    if (flags.commit) statusDoc.commitRange = flags.commit
    if (['pass', 'fail', 'blocked', 'canceled'].includes(statusDoc.status)) {
      statusDoc.endedAt = now
    }
    atomicWriteJson(paths.statusPath, statusDoc)
    return
  }

  throw new Error(`Unknown command: ${command}`)
}

try {
  main()
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
}
