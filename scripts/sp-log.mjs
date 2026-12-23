#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_SOP_TEMPLATE,
  getSopTemplate,
  listSopTemplates,
  toStageDefinitions,
} from './sop-templates.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_WORKSPACE = path.resolve(__dirname, '..', 'workspace')
const SLUG_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/
const OTTY_TAB_REGEX = /^t_[A-Za-z0-9_]+$/
const OTTY_PANE_REGEX = /^p_[A-Za-z0-9_]+$/
const AGENT_SESSION_KINDS = new Set(['codex', 'grok'])
const AGENT_SESSION_ID_REGEX = /^[0-9a-fA-F-]{8,64}$/
const STEP_FINISH_STATUSES = new Set([
  'pass',
  'fail',
  'blocked',
  'skipped',
  'pending',
  'running',
])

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

function atomicWriteFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const tmpPath = `${filePath}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`
  fs.writeFileSync(tmpPath, content, 'utf8')
  fs.renameSync(tmpPath, filePath)
}

function atomicWriteJson(filePath, data) {
  atomicWriteFile(filePath, `${JSON.stringify(data, null, 2)}\n`)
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

function getProjectDir(flags) {
  const workspace = getWorkspace(flags)
  const project = requireSlug(flags.project, 'project')
  const projectDir = resolveSafePath(path.join(workspace, 'projects'), project)
  if (!projectDir) throw new Error('Invalid project path')
  return { workspace, project, projectDir }
}

function getRunPaths(flags) {
  const { workspace, project, projectDir } = getProjectDir(flags)
  const run = requireSlug(flags.run, 'run')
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

function readStdinIfPiped() {
  if (process.stdin.isTTY) return ''
  try {
    return fs.readFileSync(0, 'utf8')
  } catch {
    return ''
  }
}

function isTrueFlag(value) {
  return value === 'true' || value === '1' || value === 'yes'
}

/** Validate optional --otty-tab / --otty-pane flags. */
function readOttyFlags(flags) {
  const result = {}
  if (flags['otty-tab'] !== undefined) {
    if (!OTTY_TAB_REGEX.test(flags['otty-tab'])) {
      throw new Error(
        'Invalid --otty-tab (got "' +
          flags['otty-tab'] +
          '"), expected /^t_[A-Za-z0-9_]+$/',
      )
    }
    result.ottyTabId = flags['otty-tab']
  }
  if (flags['otty-pane'] !== undefined) {
    if (!OTTY_PANE_REGEX.test(flags['otty-pane'])) {
      throw new Error(
        'Invalid --otty-pane (got "' +
          flags['otty-pane'] +
          '"), expected /^p_[A-Za-z0-9_]+$/',
      )
    }
    result.ottyPaneId = flags['otty-pane']
  }
  return result
}

function normalizeAgentKind(agent) {
  const a = String(agent ?? '')
    .trim()
    .toLowerCase()
  if (!a) return null
  if (a === 'codex' || a.startsWith('codex')) return 'codex'
  if (a === 'grok' || a.startsWith('grok')) return 'grok'
  return null
}

function makeAgentSession(kind, id, cwd) {
  return {
    kind,
    id,
    ...(typeof cwd === 'string' && cwd.trim() ? { cwd: cwd.trim() } : {}),
    boundAt: new Date().toISOString(),
  }
}

/**
 * Reads explicit agent session flags:
 *   --agent-session <codex|grok>:<id>
 *   --agent <codex|grok> --agent-session-id <id>
 */
function readAgentSessionFlags(flags) {
  const combined = flags['agent-session']
  const agent = flags.agent
  const sessionId = flags['agent-session-id']
  if (combined === undefined && agent === undefined && sessionId === undefined)
    return null
  let kind
  let id
  if (combined !== undefined) {
    if (combined === 'true')
      throw new Error(
        'Missing value for --agent-session (expected <codex|grok>:<id>)',
      )
    const idx = combined.indexOf(':')
    if (idx < 0)
      throw new Error(
        'Invalid --agent-session "' +
          combined +
          '" (expected <codex|grok>:<id>)',
      )
    kind = combined.slice(0, idx).trim().toLowerCase()
    id = combined.slice(idx + 1).trim()
  } else {
    if (agent === undefined || sessionId === undefined)
      throw new Error(
        'Use --agent <codex|grok> together with --agent-session-id <id>',
      )
    kind = String(agent).trim().toLowerCase()
    id = String(sessionId).trim()
  }
  if (!AGENT_SESSION_KINDS.has(kind))
    throw new Error(
      'Invalid agent session kind "' + kind + '" (expected codex|grok)',
    )
  if (!AGENT_SESSION_ID_REGEX.test(id))
    throw new Error(
      'Invalid agent session id "' + id + '" (expected /^[0-9a-fA-F-]{8,64}$/)',
    )
  return { kind, id }
}

/** Looks up one Otty pane. Never throws: returns { available, pane }. */
function lookupOttyPane(paneId) {
  const bin = process.env.SP_OTTY_BIN || '/usr/local/bin/otty'
  let output
  try {
    output = execFileSync(bin, ['pane', 'list', '--json'], {
      encoding: 'utf8',
      timeout: 4000,
      maxBuffer: 4 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch {
    return { available: false, pane: null }
  }
  try {
    const parsed = JSON.parse(output)
    const panes = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.data)
        ? parsed.data
        : Array.isArray(parsed?.panes)
          ? parsed.panes
          : []
    return {
      available: true,
      pane: panes.find((p) => p && p.id === paneId) ?? null,
      panes,
    }
  } catch {
    return { available: false, pane: null }
  }
}

/**
 * Resolves the agent session to store on a step.
 * Explicit flags win; otherwise, when a pane is given, ask Otty which agent
 * session runs in it. Returns { agentSession } or {} (keep existing).
 */
function resolveAgentSession(flags, otty, context) {
  const explicit = readAgentSessionFlags(flags)
  if (explicit) {
    let cwd
    if (otty.ottyPaneId) {
      const found = lookupOttyPane(otty.ottyPaneId)
      if (found.pane?.agent_session_id === explicit.id) cwd = found.pane.cwd
    }
    return { agentSession: makeAgentSession(explicit.kind, explicit.id, cwd) }
  }
  if (!otty.ottyPaneId) return {}
  const found = lookupOttyPane(otty.ottyPaneId)
  if (!found.available) {
    console.error(
      '[sp-log] Otty unavailable; skipped agent session auto-detection for ' +
        context +
        '. Use --agent-session <codex|grok>:<id> to bind it manually.',
    )
    return {}
  }
  if (!found.pane) {
    console.error(
      '[sp-log] Otty pane ' +
        otty.ottyPaneId +
        ' not found (closed?); skipped agent session auto-detection for ' +
        context +
        '. Use --agent-session <codex|grok>:<id> to bind it manually.',
    )
    return {}
  }
  const kind = normalizeAgentKind(found.pane.agent)
  const id = String(found.pane.agent_session_id ?? '').trim()
  if (!kind || !AGENT_SESSION_ID_REGEX.test(id)) {
    console.error(
      '[sp-log] Otty pane ' +
        otty.ottyPaneId +
        ' has no codex/grok agent session; no agent session recorded for ' +
        context +
        '.',
    )
    return {}
  }
  return { agentSession: makeAgentSession(kind, id, found.pane.cwd) }
}

function describeAgentSession(session) {
  return session ? session.kind + ':' + session.id : 'none'
}

function isStageDef(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof value.key === 'string' &&
    value.key.length > 0
  )
}

function hasStages(value) {
  return Array.isArray(value) && value.some(isStageDef)
}

/**
 * Resolve the SOP stages for a run.
 * Priority: explicit --template > project.json stages > DEFAULT_SOP_TEMPLATE.
 */
function resolveRunStages(flags, projectConfig) {
  if (flags.template !== undefined) {
    const template = getSopTemplate(flags.template)
    return { template: template.name, stages: template.stages }
  }
  if (hasStages(projectConfig?.stages)) {
    const stages = projectConfig.stages
      .filter(isStageDef)
      .map((s, index) => {
        const order = typeof s.order === 'number' ? s.order : index + 1
        return {
          ...s,
          order,
          label: typeof s.label === 'string' && s.label ? s.label : s.key,
          stepId:
            typeof s.stepId === 'string' && isValidSlug(s.stepId)
              ? s.stepId
              : `${String(order).padStart(2, '0')}-${s.key}`,
        }
      })
      .sort((a, b) => a.order - b.order)
    if (stages.every((s) => isValidSlug(s.key) && isValidSlug(s.stepId))) {
      return {
        template:
          typeof projectConfig.sopTemplate === 'string'
            ? projectConfig.sopTemplate
            : 'project',
        stages,
      }
    }
  }
  const template = getSopTemplate(DEFAULT_SOP_TEMPLATE)
  return { template: template.name, stages: template.stages }
}

function buildPlaceholderLog(step, templateName) {
  const lines = [
    `# ${step.id} · ${step.stageLabel ?? step.stage}`,
    '',
    '- 状态: pending（SOP 预填，尚未开始）',
    `- SOP 模板: ${templateName}`,
  ]
  if (step.superpowersRef)
    lines.push(`- superpowers 参考: ${step.superpowersRef}`)
  if (step.tool) lines.push(`- 默认执行方: ${step.tool}`)
  if (step.description) lines.push(`- 说明: ${step.description}`)
  if (Array.isArray(step.checklist) && step.checklist.length > 0) {
    lines.push('', '## 检查清单', '')
    for (const item of step.checklist) lines.push(`- [ ] ${item}`)
  }
  lines.push('')
  return lines.join('\n')
}

function prefillSopSteps(paths, stages, templateName) {
  fs.mkdirSync(paths.stepsDir, { recursive: true })
  return stages.map((s) => {
    const stepId = s.stepId ?? `${String(s.order).padStart(2, '0')}-${s.key}`
    const logFile = `steps/${stepId}.log`
    const logPath = resolveSafePath(paths.runDir, logFile)
    if (!logPath) throw new Error(`Invalid log path for SOP step ${stepId}`)
    const step = {
      id: stepId,
      stage: s.key,
      stageLabel: s.label ?? s.key,
      title: s.stepTitle ?? s.description ?? s.label ?? stepId,
      ...(s.defaultTool ? { tool: s.defaultTool } : {}),
      ...(s.superpowersRef ? { superpowersRef: s.superpowersRef } : {}),
      status: 'pending',
      startedAt: null,
      endedAt: null,
      logFile,
    }
    if (!fs.existsSync(logPath)) {
      atomicWriteFile(
        logPath,
        buildPlaceholderLog(
          { ...step, description: s.description, checklist: s.checklist },
          templateName,
        ),
      )
    }
    return step
  })
}

function ensureProjectJson(projectJsonPath, slug, flags) {
  if (fs.existsSync(projectJsonPath)) return
  const template = getSopTemplate(flags.template ?? DEFAULT_SOP_TEMPLATE)
  atomicWriteJson(projectJsonPath, {
    id: slug,
    name: flags.name ?? slug,
    ...(flags.description ? { description: flags.description } : {}),
    ...(flags['repo-path'] ? { repoPath: flags['repo-path'] } : {}),
    ...(flags['default-branch']
      ? { defaultBranch: flags['default-branch'] }
      : {}),
    sopTemplate: template.name,
    stages: toStageDefinitions(template.stages),
  })
}

const HELP_TEXT = [
  'sp-log — Record custom pipeline runs into superpowers-viewer/workspace',
  '',
  'Commands:',
  '  templates       [--json]                                  List standard SOP templates and stages',
  '  init-project    --project <slug> [--name "..."] [--repo-path "..."] [--default-branch "..."] [--template standard|bugfix|ui]',
  '                  (writes the SOP template stages into project.json when missing or when --template is given)',
  '  init            --project <slug> --run <id> --title "..." [--branch ...] [--worktree ...] [--actor ...] [--tags a,b]',
  '                  [--template standard|bugfix|ui] [--empty] [--otty-tab t_xxx --otty-pane p_xxx]',
  '                  (auto-prefills every SOP stage as a pending step; --empty creates no steps)',
  '                  (stage source: --template > project.json stages > default "standard")',
  '  start           --project <slug> --run <id> --step <id> --stage <stage> [--stage-label "..."] --title "..." [--tool ...]',
  '                  [--otty-tab t_xxx] [--otty-pane p_xxx] [--agent-session <kind>:<id>]',
  '                  (a prefilled pending step with the same id, or else the same stage, is updated in place)',
  '  append          --project <slug> --run <id> --step <id> [--text "..."]   (or pipe stdin)',
  '  finish          --project <slug> --run <id> --step <id> --status pass|fail|blocked|skipped [--exit-code 0] [--summary "..."] [--commit ...]',
  '                  [--otty-tab t_xxx] [--otty-pane p_xxx]',
  '  bind-session    --project <slug> --run <id> --step <id> [--otty-tab t_xxx] [--otty-pane p_xxx]',
  '                  [--agent-session <codex|grok>:<id> | --agent <codex|grok> --agent-session-id <id>]',
  '                  (attach/refresh the agent session on an existing step; reads the pane session from Otty when possible)',
  '  attach-artifact --project <slug> --run <id> --step <id> --name <file.md> [--from <path> | --text "..."]',
  '  run-status      --project <slug> --run <id> --status pass|fail|blocked|running|queued|canceled [--summary "..."]',
  '',
  'Otty bindings:',
  '  --otty-tab / --otty-pane are kept when omitted on later start / finish calls.',
  '',
  'Agent sessions (history survives closing the terminal):',
  "  Passing --otty-pane to init / start / finish / bind-session records the pane's agent session",
  '  (step.agentSession = { kind: codex|grok, id, cwd, boundAt }) as reported by Otty.',
  '  --agent-session <codex|grok>:<id> (or --agent + --agent-session-id) sets it explicitly,',
  '  e.g. after the pane was closed. An existing agentSession is never dropped by later calls.',
  '',
  'Global options:',
  '  --workspace <dir>   Override workspace directory (default: <repo>/workspace, or FLOW_VIEWER_WORKSPACE)',
  '',
].join('\n')

function printHelp() {
  console.log(HELP_TEXT)
}

function printTemplates(flags) {
  const templates = listSopTemplates()
  if (isTrueFlag(flags.json)) {
    console.log(
      JSON.stringify(
        {
          default: DEFAULT_SOP_TEMPLATE,
          templates: templates.map((t) => ({
            ...t,
            stages: toStageDefinitions(t.stages),
          })),
        },
        null,
        2,
      ),
    )
    return
  }
  for (const template of templates) {
    const marker = template.name === DEFAULT_SOP_TEMPLATE ? ' (default)' : ''
    console.log(`${template.name + marker} — ${template.label}`)
    console.log(`  ${template.description}`)
    for (const s of template.stages) {
      console.log(
        '  ' +
          s.stepId +
          '  ' +
          s.key.padEnd(9) +
          '  ' +
          s.label +
          '  [' +
          s.defaultTool +
          ']  superpowers: ' +
          s.superpowersRef,
      )
    }
    console.log('')
  }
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

  if (command === 'templates') {
    printTemplates(flags)
    return
  }

  if (command === 'init-project') {
    const { project, projectDir } = getProjectDir(flags)
    fs.mkdirSync(path.join(projectDir, 'runs'), { recursive: true })
    const projectJsonPath = path.join(projectDir, 'project.json')
    const existing = readJsonIfExists(projectJsonPath) ?? {}
    const explicitTemplate = flags.template !== undefined
    const template =
      explicitTemplate || !hasStages(existing.stages)
        ? getSopTemplate(
            flags.template ?? existing.sopTemplate ?? DEFAULT_SOP_TEMPLATE,
          )
        : null
    atomicWriteJson(projectJsonPath, {
      ...existing,
      id: project,
      name: flags.name ?? existing.name ?? project,
      ...(flags.description ? { description: flags.description } : {}),
      ...(flags['repo-path'] ? { repoPath: flags['repo-path'] } : {}),
      ...(flags['default-branch']
        ? { defaultBranch: flags['default-branch'] }
        : {}),
      ...(template
        ? {
            sopTemplate: template.name,
            stages: toStageDefinitions(template.stages),
          }
        : {}),
    })
    console.log(projectJsonPath)
    return
  }

  const paths = getRunPaths(flags)
  if (command === 'init' && flags.template !== undefined) {
    getSopTemplate(flags.template)
  }
  ensureProjectJson(paths.projectJsonPath, paths.project, flags)

  if (command === 'init') {
    const otty = readOttyFlags(flags)
    const session = resolveAgentSession(flags, otty, 'init')
    fs.mkdirSync(paths.stepsDir, { recursive: true })
    fs.mkdirSync(paths.artifactsDir, { recursive: true })
    const existing = readJsonIfExists(paths.statusPath)
    const tags = flags.tags
      ? flags.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : (existing?.tags ?? [])
    const existingSteps = Array.isArray(existing?.steps) ? existing.steps : []
    let steps = existingSteps
    let sop = {}
    if (existingSteps.length === 0 && !isTrueFlag(flags.empty)) {
      const projectConfig = readJsonIfExists(paths.projectJsonPath)
      const resolved = resolveRunStages(flags, projectConfig)
      steps = prefillSopSteps(paths, resolved.stages, resolved.template)
      sop = {
        sopTemplate: resolved.template,
        stages: toStageDefinitions(resolved.stages),
      }
    } else if (existing?.sopTemplate) {
      sop = {
        sopTemplate: existing.sopTemplate,
        ...(existing.stages ? { stages: existing.stages } : {}),
      }
    }
    if (
      (Object.keys(otty).length > 0 || session.agentSession) &&
      steps.length > 0
    ) {
      // Bind the Otty pane to the execute stage (or the first step).
      const target = steps.find((s) => s.stage === 'execute') ?? steps[0]
      steps = steps.map((s) =>
        s === target ? { ...s, ...otty, ...session } : s,
      )
    } else if (session.agentSession && steps.length > 0) {
      const target = steps.find((s) => s.stage === 'execute') ?? steps[0]
      steps = steps.map((s) => (s === target ? { ...s, ...session } : s))
    }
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
      ...(existing?.endedAt ? { endedAt: existing.endedAt } : {}),
      tags,
      ...sop,
      steps,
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
    const otty = readOttyFlags(flags)
    const session = resolveAgentSession(flags, otty, 'start ' + stepId)

    let idx = statusDoc.steps.findIndex((s) => s.id === stepId)
    let matchedPrefilled = false
    if (idx < 0 && flags.stage) {
      // Reuse the prefilled pending SOP step of the same stage instead of duplicating it.
      idx = statusDoc.steps.findIndex(
        (s) => s.stage === flags.stage && s.status === 'pending',
      )
      matchedPrefilled = idx >= 0
    }
    const prev = idx >= 0 ? statusDoc.steps[idx] : null
    const effectiveId = matchedPrefilled ? prev.id : stepId
    const logFile = prev?.logFile ?? `steps/${effectiveId}.log`
    fs.mkdirSync(paths.stepsDir, { recursive: true })
    const logPath = resolveSafePath(paths.runDir, logFile)
    if (!logPath) throw new Error('Invalid log path')
    if (!fs.existsSync(logPath)) {
      fs.writeFileSync(logPath, '', 'utf8')
    }

    const stepObj = {
      ...(prev ?? {}),
      id: effectiveId,
      stage: flags.stage ?? prev?.stage ?? 'execute',
      ...(flags['stage-label'] ? { stageLabel: flags['stage-label'] } : {}),
      title: flags.title ?? prev?.title ?? effectiveId,
      ...(flags.tool ? { tool: flags.tool } : {}),
      ...otty,
      ...session,
      status: 'running',
      startedAt:
        prev?.status === 'running' && prev?.startedAt ? prev.startedAt : now,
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
    const otty = readOttyFlags(flags)
    const session = resolveAgentSession(flags, otty, 'finish ' + stepId)
    const idx = statusDoc.steps.findIndex((s) => s.id === stepId)
    if (idx < 0)
      throw new Error(`Step "${stepId}" not found in run "${paths.run}".`)
    const step = statusDoc.steps[idx]
    const nextStatus = flags.status ?? 'pass'
    if (!STEP_FINISH_STATUSES.has(nextStatus)) {
      throw new Error(
        'Invalid --status "' +
          nextStatus +
          '" (expected pass|fail|blocked|skipped)',
      )
    }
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
      ...otty,
      ...session,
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

  if (command === 'bind-session' || command === 'bind') {
    const stepId = requireSlug(flags.step, 'step')
    const otty = readOttyFlags(flags)
    const idx = statusDoc.steps.findIndex((s) => s.id === stepId)
    if (idx < 0)
      throw new Error(
        'Step "' + stepId + '" not found in run "' + paths.run + '".',
      )
    const step = statusDoc.steps[idx]
    const paneForLookup =
      otty.ottyPaneId ??
      (typeof step.ottyPaneId === 'string' &&
      OTTY_PANE_REGEX.test(step.ottyPaneId)
        ? step.ottyPaneId
        : undefined)
    if (!paneForLookup && readAgentSessionFlags(flags) === null)
      throw new Error(
        'bind-session needs --otty-pane, an existing ottyPaneId on the step, or --agent-session <codex|grok>:<id>',
      )
    const session = resolveAgentSession(
      flags,
      paneForLookup ? { ottyPaneId: paneForLookup } : {},
      'bind-session ' + stepId,
    )
    // Status, timestamps and logs are left untouched.
    statusDoc.steps[idx] = { ...step, ...otty, ...session }
    atomicWriteJson(paths.statusPath, statusDoc)
    console.log(
      stepId +
        ' agentSession=' +
        describeAgentSession(statusDoc.steps[idx].agentSession) +
        ' ottyPaneId=' +
        (statusDoc.steps[idx].ottyPaneId ?? '-'),
    )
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
