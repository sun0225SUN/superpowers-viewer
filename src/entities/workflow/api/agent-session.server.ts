import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { isAgentSessionId, isAgentSessionKind } from '../lib/parsers'
import type {
  AgentSessionEntry,
  AgentSessionHistory,
  AgentSessionKind,
} from '../model/types'

/** Max bytes read from one transcript (tail is kept when larger). */
const MAX_READ_BYTES = 32 * 1024 * 1024
/** Max characters of transcript text returned. */
const MAX_TOTAL_CHARS = 1_000_000
/** Max entries returned (most recent kept). */
const MAX_ENTRIES = 800
/** Max characters per entry. */
const MAX_ENTRY_CHARS = 8_000

export interface AgentSessionRoots {
  codex: string[]
  grok: string[]
}

export function getAgentSessionRoots(): AgentSessionRoots {
  const home = os.homedir()
  const codexHome = process.env.SP_CODEX_HOME
    ? path.resolve(process.env.SP_CODEX_HOME)
    : path.join(home, '.codex')
  const grokHome = process.env.SP_GROK_HOME
    ? path.resolve(process.env.SP_GROK_HOME)
    : path.join(home, '.grok')
  return {
    codex: [
      path.join(codexHome, 'sessions'),
      path.join(codexHome, 'archived_sessions'),
    ],
    grok: [path.join(grokHome, 'sessions')],
  }
}

function realOrNull(p: string): string | null {
  try {
    return fs.realpathSync(p)
  } catch {
    return null
  }
}

function isInside(root: string, target: string): boolean {
  const rel = path.relative(root, target)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

/** Returns the real path of candidate only if it resolves inside one of the roots. */
function guardInsideRoots(candidate: string, roots: string[]): string | null {
  const real = realOrNull(candidate)
  if (!real) return null
  for (const root of roots) {
    const realRoot = realOrNull(root)
    if (realRoot && isInside(realRoot, real) && real !== realRoot) return real
  }
  return null
}

function listDirs(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() || d.isSymbolicLink())
      .map((d) => d.name)
  } catch {
    return []
  }
}

function listFiles(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isFile() || d.isSymbolicLink())
      .map((d) => d.name)
  } catch {
    return []
  }
}

function isCodexSessionFile(name: string, id: string): boolean {
  const lower = name.toLowerCase()
  const suffix = ('-' + id + '.jsonl').toLowerCase()
  return (
    lower.startsWith('rollout-') &&
    (lower.endsWith(suffix) || lower.endsWith(suffix + '.zst'))
  )
}

function findCodexSession(
  id: string,
  roots: string[],
): { file: string; archived: boolean } | null {
  const matches: { file: string; archived: boolean }[] = []
  roots.forEach((root, rootIndex) => {
    const dirs: string[] = [root]
    if (rootIndex === 0) {
      // sessions/YYYY/MM/DD
      for (const y of listDirs(root)) {
        if (!/^\d{4}$/.test(y)) continue
        const yd = path.join(root, y)
        for (const m of listDirs(yd)) {
          if (!/^\d{2}$/.test(m)) continue
          const md = path.join(yd, m)
          for (const d of listDirs(md)) {
            if (!/^\d{2}$/.test(d)) continue
            dirs.push(path.join(md, d))
          }
        }
      }
    }
    for (const dir of dirs) {
      for (const name of listFiles(dir)) {
        if (!isCodexSessionFile(name, id)) continue
        const safe = guardInsideRoots(path.join(dir, name), roots)
        if (safe) matches.push({ file: safe, archived: rootIndex > 0 })
      }
    }
  })
  // Prefer the live sessions dir, then the plain .jsonl over .zst.
  matches.sort(
    (a, b) =>
      Number(a.archived) - Number(b.archived) ||
      Number(a.file.endsWith('.zst')) - Number(b.file.endsWith('.zst')),
  )
  return matches[0] ?? null
}

function findGrokSession(
  id: string,
  roots: string[],
): { dir: string; file: string } | null {
  for (const root of roots) {
    for (const group of listDirs(root)) {
      const dir = guardInsideRoots(path.join(root, group, id), roots)
      if (!dir) continue
      let stat: fs.Stats
      try {
        stat = fs.statSync(dir)
      } catch {
        continue
      }
      if (!stat.isDirectory()) continue
      for (const name of ['updates.jsonl', 'chat_history.jsonl']) {
        const file = guardInsideRoots(path.join(dir, name), roots)
        if (file && fs.existsSync(file)) return { dir, file }
      }
    }
  }
  return null
}

function readTranscript(file: string): {
  text: string
  size: number
  mtime: string
  truncatedHead: boolean
} {
  const stat = fs.statSync(file)
  const size = stat.size
  const mtime = stat.mtime.toISOString()
  if (file.endsWith('.zst')) {
    const compressed = fs.readFileSync(file)
    const buf = zlib.zstdDecompressSync(compressed, {
      maxOutputLength: MAX_READ_BYTES,
    })
    return { text: buf.toString('utf8'), size, mtime, truncatedHead: false }
  }
  if (size <= MAX_READ_BYTES) {
    return {
      text: fs.readFileSync(file, 'utf8'),
      size,
      mtime,
      truncatedHead: false,
    }
  }
  const fd = fs.openSync(file, 'r')
  try {
    const buf = Buffer.alloc(MAX_READ_BYTES)
    const read = fs.readSync(fd, buf, 0, MAX_READ_BYTES, size - MAX_READ_BYTES)
    let text = buf.subarray(0, read).toString('utf8')
    const nl = text.indexOf('\n')
    if (nl >= 0) text = text.slice(nl + 1)
    return { text, size, mtime, truncatedHead: true }
  } finally {
    fs.closeSync(fd)
  }
}

const SECRET_PATTERNS: [RegExp, string][] = [
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [REDACTED]'],
  [/\bsk-[A-Za-z0-9_-]{12,}/g, '[REDACTED]'],
  [
    /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g,
    '[REDACTED]',
  ],
  [/\bglpat-[A-Za-z0-9_-]{12,}/g, '[REDACTED]'],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, '[REDACTED]'],
  [/\bxai-[A-Za-z0-9_-]{12,}/g, '[REDACTED]'],
  [/\bAKIA[0-9A-Z]{16}\b/g, '[REDACTED]'],
  [
    /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g,
    '[REDACTED]',
  ],
  [
    /((?:api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|auth[_-]?token|secret|password|passwd|token)["']?\s*[:=]\s*["']?)([^\s"',;]{6,})/gi,
    '$1[REDACTED]',
  ],
]

export function redactSecrets(text: string): string {
  let out = text
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    out = out.replace(pattern, replacement)
  }
  return out
}

function clip(text: string): string {
  if (text.length <= MAX_ENTRY_CHARS) return text
  return (
    text.slice(0, MAX_ENTRY_CHARS) +
    '\n… [' +
    (text.length - MAX_ENTRY_CHARS) +
    ' chars omitted]'
  )
}

function textOf(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part
        if (part && typeof part === 'object') {
          const p = part as Record<string, unknown>
          if (typeof p.text === 'string') return p.text
          if (p.content && typeof p.content === 'object') {
            const inner = p.content as Record<string, unknown>
            if (typeof inner.text === 'string') return inner.text
          }
        }
        return ''
      })
      .filter(Boolean)
      .join('\n')
  }
  if (content && typeof content === 'object') {
    // grok message chunks use a single { type: 'text', text } content block.
    const c = content as Record<string, unknown>
    if (typeof c.text === 'string') return c.text
    return JSON.stringify(content)
  }
  return ''
}

function parseLines(text: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = []
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    try {
      const parsed = JSON.parse(trimmed)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
        out.push(parsed as Record<string, unknown>)
    } catch {
      // Skip partial or corrupt lines.
    }
  }
  return out
}

function rec(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

const CODEX_CONTEXT_PREFIXES = [
  '# AGENTS.md instructions',
  '<environment_context>',
  '<user_instructions>',
  '<permissions instructions>',
  '<turn_context>',
  '<system',
]

interface ParsedTranscript {
  entries: AgentSessionEntry[]
  cwd: string | null
  title: string | null
  startedAt: string | null
}

export function parseCodexTranscript(text: string): ParsedTranscript {
  const entries: AgentSessionEntry[] = []
  let cwd: string | null = null
  let startedAt: string | null = null
  const callNames = new Map<string, string>()
  for (const line of parseLines(text)) {
    const ts = str(line.timestamp) ?? null
    const payload = rec(line.payload)
    if (line.type === 'session_meta') {
      cwd = str(payload.cwd) ?? cwd
      startedAt = str(payload.timestamp) ?? ts ?? startedAt
      continue
    }
    if (line.type !== 'response_item') continue
    const ptype = payload.type
    if (ptype === 'message') {
      const role = payload.role
      if (role !== 'user' && role !== 'assistant') continue
      const body = textOf(payload.content).trim()
      if (!body) continue
      if (
        role === 'user' &&
        CODEX_CONTEXT_PREFIXES.some((p) => body.startsWith(p))
      )
        continue
      entries.push({ role, timestamp: ts, text: body })
      continue
    }
    if (
      ptype === 'function_call' ||
      ptype === 'custom_tool_call' ||
      ptype === 'local_shell_call'
    ) {
      const name =
        str(payload.name) ?? (ptype === 'local_shell_call' ? 'shell' : 'tool')
      const callId = str(payload.call_id)
      let input = ''
      if (ptype === 'function_call') input = str(payload.arguments) ?? ''
      else if (ptype === 'custom_tool_call') input = str(payload.input) ?? ''
      else input = JSON.stringify(rec(payload.action))
      if (callId) callNames.set(callId, name)
      entries.push({
        role: 'tool_call',
        timestamp: ts,
        name,
        ...(callId ? { callId } : {}),
        text: input,
      })
      continue
    }
    if (
      ptype === 'function_call_output' ||
      ptype === 'custom_tool_call_output'
    ) {
      const callId = str(payload.call_id)
      const output =
        typeof payload.output === 'string'
          ? payload.output
          : textOf(payload.output) || JSON.stringify(payload.output ?? '')
      const name = callId ? callNames.get(callId) : undefined
      entries.push({
        role: 'tool_result',
        timestamp: ts,
        ...(name ? { name } : {}),
        ...(callId ? { callId } : {}),
        text: output,
      })
    }
  }
  return { entries, cwd, title: null, startedAt }
}

function isoFromSeconds(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  const ms = value > 1e12 ? value : value * 1000
  const d = new Date(ms)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

export function parseGrokUpdates(text: string): AgentSessionEntry[] {
  const entries: AgentSessionEntry[] = []
  const callIndex = new Map<string, number>()
  let pending: AgentSessionEntry | null = null
  const flush = () => {
    if (pending) {
      pending.text = pending.text.trim()
      if (pending.text) entries.push(pending)
      pending = null
    }
  }
  for (const line of parseLines(text)) {
    const update = rec(rec(line.params).update)
    const kind = update.sessionUpdate
    const ts = isoFromSeconds(line.timestamp)
    if (kind === 'user_message_chunk' || kind === 'agent_message_chunk') {
      const role = kind === 'user_message_chunk' ? 'user' : 'assistant'
      const chunk = textOf(update.content)
      if (pending && pending.role === role) {
        pending.text += chunk
      } else {
        flush()
        pending = { role, timestamp: ts, text: chunk }
      }
      continue
    }
    if (kind === 'tool_call') {
      flush()
      const callId = str(update.toolCallId)
      const name = str(update.title) ?? 'tool'
      const input =
        update.rawInput === undefined
          ? ''
          : typeof update.rawInput === 'string'
            ? update.rawInput
            : JSON.stringify(update.rawInput)
      if (callId) callIndex.set(callId, entries.length)
      entries.push({
        role: 'tool_call',
        timestamp: ts,
        name,
        ...(callId ? { callId } : {}),
        text: input,
      })
      continue
    }
    if (kind === 'tool_call_update') {
      const status = str(update.status)
      if (status !== 'completed' && status !== 'failed') continue
      flush()
      const callId = str(update.toolCallId)
      let output = textOf(update.content)
      if (!output && update.rawOutput !== undefined) {
        output =
          typeof update.rawOutput === 'string'
            ? update.rawOutput
            : JSON.stringify(update.rawOutput)
      }
      const idx = callId ? callIndex.get(callId) : undefined
      const name = idx !== undefined ? entries[idx].name : undefined
      entries.push({
        role: 'tool_result',
        timestamp: ts,
        status,
        ...(name ? { name } : {}),
        ...(callId ? { callId } : {}),
        text: output,
      })
    }
  }
  flush()
  return entries
}

export function parseGrokChatHistory(text: string): AgentSessionEntry[] {
  const entries: AgentSessionEntry[] = []
  const names = new Map<string, string>()
  for (const line of parseLines(text)) {
    if (line.type === 'user') {
      if (line.synthetic_reason) continue
      const body = textOf(line.content).trim()
      if (!body) continue
      if (line.prompt_index === undefined && body.startsWith('<user_info>'))
        continue
      const query = body.match(/<user_query>\n?([\s\S]*?)\n?<\/user_query>/)
      entries.push({
        role: 'user',
        timestamp: null,
        text: query ? query[1] : body,
      })
      continue
    }
    if (line.type === 'assistant') {
      const body = textOf(line.content).trim()
      if (body) entries.push({ role: 'assistant', timestamp: null, text: body })
      if (Array.isArray(line.tool_calls)) {
        for (const raw of line.tool_calls) {
          const call = rec(raw)
          const callId = str(call.id)
          const name = str(call.name) ?? 'tool'
          if (callId) names.set(callId, name)
          entries.push({
            role: 'tool_call',
            timestamp: null,
            name,
            ...(callId ? { callId } : {}),
            text:
              typeof call.arguments === 'string'
                ? call.arguments
                : JSON.stringify(call.arguments ?? ''),
          })
        }
      }
      continue
    }
    if (line.type === 'tool_result') {
      const callId = str(line.tool_call_id)
      const name = callId ? names.get(callId) : undefined
      entries.push({
        role: 'tool_result',
        timestamp: null,
        ...(name ? { name } : {}),
        ...(callId ? { callId } : {}),
        text: textOf(line.content),
      })
    }
  }
  return entries
}

function capEntries(entries: AgentSessionEntry[]): {
  entries: AgentSessionEntry[]
  truncated: boolean
} {
  let truncated = false
  const cleaned = entries.map((e) => {
    const text = clip(e.text)
    if (text !== e.text) truncated = true
    return { ...e, text: redactSecrets(text) }
  })
  const kept: AgentSessionEntry[] = []
  let chars = 0
  for (let i = cleaned.length - 1; i >= 0; i--) {
    const e = cleaned[i]
    if (kept.length >= MAX_ENTRIES || chars + e.text.length > MAX_TOTAL_CHARS) {
      truncated = true
      break
    }
    kept.push(e)
    chars += e.text.length
  }
  kept.reverse()
  return { entries: kept, truncated }
}

function notFound(kind: AgentSessionKind, id: string): AgentSessionHistory {
  return {
    kind,
    id,
    found: false,
    file: null,
    size: null,
    modifiedAt: null,
    cwd: null,
    title: null,
    startedAt: null,
    entries: [],
    totalEntries: 0,
    truncated: false,
  }
}

/**
 * Locates and parses an agent session transcript. Read-only.
 * Returns null for invalid kind/id, and found:false when no file exists.
 */
export function readAgentSession(
  kindRaw: string,
  idRaw: string,
  roots: AgentSessionRoots = getAgentSessionRoots(),
): AgentSessionHistory | null {
  const kind = kindRaw.toLowerCase()
  if (!isAgentSessionKind(kind) || !isAgentSessionId(idRaw)) return null
  const id = idRaw

  let file: string | null = null
  let grokDir: string | null = null
  if (kind === 'codex') {
    file = findCodexSession(id, roots.codex)?.file ?? null
  } else {
    const found = findGrokSession(id, roots.grok)
    file = found?.file ?? null
    grokDir = found?.dir ?? null
  }
  if (!file) return notFound(kind, id)

  let raw: ReturnType<typeof readTranscript>
  try {
    raw = readTranscript(file)
  } catch {
    return notFound(kind, id)
  }

  let parsed: ParsedTranscript
  if (kind === 'codex') {
    parsed = parseCodexTranscript(raw.text)
  } else {
    let entries = file.endsWith('updates.jsonl')
      ? parseGrokUpdates(raw.text)
      : []
    if (entries.length === 0 && grokDir) {
      const chat = guardInsideRoots(
        path.join(grokDir, 'chat_history.jsonl'),
        roots.grok,
      )
      if (chat) {
        try {
          entries = parseGrokChatHistory(readTranscript(chat).text)
        } catch {
          entries = []
        }
      }
    }
    let cwd: string | null = null
    let title: string | null = null
    let startedAt: string | null = null
    if (grokDir) {
      const summary = guardInsideRoots(
        path.join(grokDir, 'summary.json'),
        roots.grok,
      )
      if (summary) {
        try {
          const s = rec(JSON.parse(fs.readFileSync(summary, 'utf8')))
          cwd = str(rec(s.info).cwd) ?? null
          title = str(s.generated_title) ?? str(s.session_summary) ?? null
          startedAt = str(s.created_at) ?? null
        } catch {
          // summary is optional
        }
      }
      if (!cwd) {
        try {
          cwd = decodeURIComponent(path.basename(path.dirname(grokDir)))
        } catch {
          cwd = null
        }
      }
    }
    parsed = { entries, cwd, title, startedAt }
  }

  const capped = capEntries(parsed.entries)
  return {
    kind,
    id,
    found: true,
    file,
    size: raw.size,
    modifiedAt: raw.mtime,
    cwd: parsed.cwd,
    title: parsed.title,
    startedAt: parsed.startedAt,
    entries: capped.entries,
    totalEntries: parsed.entries.length,
    truncated: capped.truncated || raw.truncatedHead,
  }
}
