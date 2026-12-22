'use client'

import {
  ArrowDownToLine,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileText,
  GitCommitHorizontal,
  Search,
  Terminal,
  WrapText,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  type ArtifactPayload,
  fetchArtifact,
  fetchStepLog,
  StatusIcon,
  type StepLogPayload,
  type WorkflowStep,
} from '@/entities/workflow'
import { parseAnsiLine, stripAnsi } from '@/shared/lib/ansi'
import { cn } from '@/shared/lib/cn'
import { formatDuration } from '@/shared/lib/format'
import { MarkdownView } from '@/shared/ui/markdown-view'

interface StepLogViewerProps {
  projectKey: string
  runId: string
  step: WorkflowStep
  stageLabel: string
  expanded: boolean
  highlighted: boolean
  refreshToken: number
  onToggle: () => void
}

function renderHighlightedText(text: string, query: string) {
  if (!query) return text
  const lower = text.toLowerCase()
  const qLower = query.toLowerCase()
  const parts: Array<{ text: string; match: boolean }> = []
  let start = 0
  let idx = lower.indexOf(qLower, start)
  while (idx !== -1) {
    if (idx > start) {
      parts.push({ text: text.slice(start, idx), match: false })
    }
    parts.push({ text: text.slice(idx, idx + query.length), match: true })
    start = idx + query.length
    idx = lower.indexOf(qLower, start)
  }
  if (start < text.length) {
    parts.push({ text: text.slice(start), match: false })
  }
  let offset = 0
  return parts.map((part) => {
    const key = `${part.match ? 'm' : 't'}-${offset}`
    offset += part.text.length
    return part.match ? (
      <mark
        key={key}
        className='rounded-xs bg-amber-400/35 px-0.5 text-amber-100'
      >
        {part.text}
      </mark>
    ) : (
      <span key={key}>{part.text}</span>
    )
  })
}

export function StepLogViewer({
  projectKey,
  runId,
  step,
  stageLabel,
  expanded,
  highlighted,
  refreshToken,
  onToggle,
}: StepLogViewerProps) {
  const t = useTranslations('step')
  const [activeTab, setActiveTab] = useState<'logs' | 'artifacts'>('logs')
  const [logData, setLogData] = useState<StepLogPayload | null>(null)
  const [loadingLog, setLoadingLog] = useState(false)
  const [logQuery, setLogQuery] = useState('')
  const [wrapLines, setWrapLines] = useState(false)
  const [liveTail, setLiveTail] = useState(step.status === 'running')
  const [copied, setCopied] = useState(false)

  const [selectedArtifactPath, setSelectedArtifactPath] = useState<
    string | null
  >(step.artifacts[0]?.path ?? null)
  const [artifactData, setArtifactData] = useState<ArtifactPayload | null>(null)
  const [loadingArtifact, setLoadingArtifact] = useState(false)

  const scrollRef = useRef<HTMLDivElement>(null)

  const loadLog = useCallback(async () => {
    setLoadingLog(true)
    try {
      const payload = await fetchStepLog(projectKey, runId, step.id)
      setLogData(payload)
    } catch {
      setLogData(null)
    } finally {
      setLoadingLog(false)
    }
  }, [projectKey, runId, step.id])

  useEffect(() => {
    if (!expanded || refreshToken < 0) return
    void loadLog()
  }, [expanded, refreshToken, loadLog])

  useEffect(() => {
    if (
      !expanded ||
      activeTab !== 'artifacts' ||
      !selectedArtifactPath ||
      refreshToken < 0
    )
      return
    let active = true
    setLoadingArtifact(true)
    fetchArtifact(projectKey, runId, selectedArtifactPath)
      .then((payload) => {
        if (active) setArtifactData(payload)
      })
      .catch(() => {
        if (active) setArtifactData(null)
      })
      .finally(() => {
        if (active) setLoadingArtifact(false)
      })
    return () => {
      active = false
    }
  }, [
    expanded,
    activeTab,
    selectedArtifactPath,
    projectKey,
    runId,
    refreshToken,
  ])

  const lineCount = logData?.lines.length ?? 0
  useEffect(() => {
    if (liveTail && lineCount >= 0 && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [lineCount, liveTail])

  const filteredLines = useMemo(() => {
    const lines = logData?.lines ?? []
    const q = logQuery.trim().toLowerCase()
    return lines
      .map((line, index) => ({
        lineNumber: (logData?.offset ?? 0) + index + 1,
        raw: line,
        plain: stripAnsi(line),
      }))
      .filter((entry) => (!q ? true : entry.plain.toLowerCase().includes(q)))
  }, [logData, logQuery])

  const handleCopy = async () => {
    const text = (logData?.lines ?? []).map((l) => stripAnsi(l)).join('\n')
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // ignore clipboard errors
    }
  }

  const handleDownload = () => {
    const text = (logData?.lines ?? []).map((l) => stripAnsi(l)).join('\n')
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${runId}-${step.id}.log`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <section
      id={`step-${step.id}`}
      data-stage={step.stage}
      className={cn(
        'bg-card overflow-hidden rounded-lg border transition-colors',
        step.status === 'fail'
          ? 'border-red-500/40'
          : step.status === 'blocked'
            ? 'border-amber-500/40'
            : step.status === 'running'
              ? 'border-sky-500/40'
              : 'border-border',
        highlighted && 'ring-primary/35 ring-2',
      )}
    >
      <button
        type='button'
        onClick={onToggle}
        className='hover:bg-muted/40 flex w-full items-start justify-between gap-3 px-3.5 py-2.5 text-left transition-colors'
      >
        <div className='flex min-w-0 flex-1 items-start gap-2.5'>
          <span className='text-muted-foreground mt-0.5'>
            {expanded ? (
              <ChevronDown className='size-4' />
            ) : (
              <ChevronRight className='size-4' />
            )}
          </span>
          <StatusIcon status={step.status} className='mt-0.5 size-4' />
          <div className='min-w-0 flex-1'>
            <div className='flex flex-wrap items-center gap-1.5'>
              <span className='text-foreground text-sm font-medium'>
                {step.title}
              </span>
              <span className='border-border bg-muted/60 py-0.2 text-muted-foreground rounded border px-1.5 font-mono text-[10px]'>
                {stageLabel}
              </span>
              {step.tool ? (
                <span className='border-border/80 bg-background py-0.2 text-foreground/80 rounded border px-1.5 font-mono text-[10px]'>
                  {step.tool}
                </span>
              ) : null}
              {step.exitCode !== null && step.exitCode !== undefined ? (
                <span
                  className={cn(
                    'py-0.2 rounded px-1.5 font-mono text-[10px]',
                    step.exitCode === 0
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                      : 'bg-red-500/15 text-red-700 dark:text-red-400',
                  )}
                >
                  {t('exitCode', { code: step.exitCode })}
                </span>
              ) : null}
              {step.commitRange ? (
                <span className='text-muted-foreground inline-flex items-center gap-1 font-mono text-[10px]'>
                  <GitCommitHorizontal className='size-3' />
                  {step.commitRange}
                </span>
              ) : null}
            </div>
            {step.summary ? (
              <p className='text-muted-foreground mt-1 line-clamp-2 text-xs leading-relaxed'>
                {step.summary}
              </p>
            ) : null}
          </div>
        </div>

        <div className='flex shrink-0 items-center gap-2 pt-0.5'>
          {step.artifacts.length > 0 ? (
            <span className='border-border bg-muted/50 text-muted-foreground hidden items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] sm:inline-flex'>
              <FileText className='size-3' />
              {step.artifacts.length}
            </span>
          ) : null}
          <span className='text-muted-foreground font-mono text-xs'>
            {formatDuration(step.durationMs)}
          </span>
        </div>
      </button>

      {expanded ? (
        <div className='border-border border-t'>
          {/* Sub-toolbar */}
          <div className='border-border bg-muted/30 flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5'>
            <div className='flex items-center gap-1'>
              <button
                type='button'
                onClick={() => setActiveTab('logs')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  activeTab === 'logs'
                    ? 'bg-background text-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Terminal className='size-3.5' />
                {t('logsTab')}
              </button>
              {step.artifacts.length > 0 ? (
                <button
                  type='button'
                  onClick={() => setActiveTab('artifacts')}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                    activeTab === 'artifacts'
                      ? 'bg-background text-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <FileText className='size-3.5' />
                  {t('artifactsTab', { count: step.artifacts.length })}
                </button>
              ) : null}
            </div>

            {activeTab === 'logs' ? (
              <div className='flex flex-wrap items-center gap-1.5'>
                <div className='relative'>
                  <Search className='text-muted-foreground pointer-events-none absolute top-1/2 left-2 size-3 -translate-y-1/2' />
                  <input
                    value={logQuery}
                    onChange={(e) => setLogQuery(e.target.value)}
                    placeholder={t('searchLogs')}
                    className='border-input bg-background focus:border-ring h-7 w-40 rounded-md border pr-2 pl-6.5 text-xs outline-none sm:w-48'
                  />
                </div>
                {logQuery.trim() ? (
                  <span className='text-muted-foreground font-mono text-[11px]'>
                    {t('matches', { count: filteredLines.length })}
                  </span>
                ) : null}
                <button
                  type='button'
                  onClick={() => setWrapLines((v) => !v)}
                  title={t('wrap')}
                  className={cn(
                    'inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs transition-colors',
                    wrapLines
                      ? 'border-primary/40 bg-primary/10 text-foreground'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground',
                  )}
                >
                  <WrapText className='size-3' />
                  <span className='hidden md:inline'>{t('wrap')}</span>
                </button>
                <button
                  type='button'
                  onClick={() => setLiveTail((v) => !v)}
                  title={t('liveTail')}
                  className={cn(
                    'inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs transition-colors',
                    liveTail
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground',
                  )}
                >
                  <ArrowDownToLine className='size-3' />
                  <span className='hidden md:inline'>{t('liveTail')}</span>
                </button>
                <button
                  type='button'
                  onClick={handleCopy}
                  className='border-border bg-background text-muted-foreground hover:text-foreground inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs transition-colors'
                >
                  {copied ? (
                    <Check className='size-3 text-emerald-500' />
                  ) : (
                    <Copy className='size-3' />
                  )}
                  <span className='hidden sm:inline'>
                    {copied ? t('copied') : t('copy')}
                  </span>
                </button>
                <button
                  type='button'
                  onClick={handleDownload}
                  className='border-border bg-background text-muted-foreground hover:text-foreground inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs transition-colors'
                >
                  <Download className='size-3' />
                  <span className='hidden sm:inline'>{t('download')}</span>
                </button>
              </div>
            ) : (
              <div className='flex flex-wrap items-center gap-1'>
                {step.artifacts.map((artifact) => (
                  <button
                    key={artifact.path}
                    type='button'
                    onClick={() => setSelectedArtifactPath(artifact.path)}
                    className={cn(
                      'rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors',
                      selectedArtifactPath === artifact.path
                        ? 'border-primary/40 bg-primary/10 text-foreground'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {artifact.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {activeTab === 'logs' ? (
            <div className='bg-zinc-950 text-zinc-100'>
              {logData?.truncated ? (
                <div className='border-b border-amber-500/30 bg-amber-950/50 px-3 py-1.5 font-mono text-[11px] text-amber-200'>
                  {t('truncatedBanner', {
                    bytes: logData.byteSize.toLocaleString(),
                  })}
                </div>
              ) : null}

              <div
                ref={scrollRef}
                className='max-h-96 overflow-auto p-2 font-mono text-xs leading-5'
              >
                {loadingLog && !logData ? (
                  <div className='px-2 py-4 text-zinc-400'>
                    {t('loadingLog')}
                  </div>
                ) : filteredLines.length === 0 ? (
                  <div className='px-2 py-4 text-zinc-500'>{t('emptyLog')}</div>
                ) : (
                  <div className='min-w-max'>
                    {filteredLines.map((entry) => {
                      const segments = parseAnsiLine(entry.raw)
                      return (
                        <div
                          key={entry.lineNumber}
                          className='flex gap-3 rounded-xs px-1.5 hover:bg-zinc-900/90'
                        >
                          <span className='w-9 shrink-0 text-right text-zinc-600 select-none'>
                            {entry.lineNumber}
                          </span>
                          <span
                            className={cn(
                              'flex-1',
                              wrapLines
                                ? 'break-all whitespace-pre-wrap'
                                : 'whitespace-pre',
                            )}
                          >
                            {segments.map((seg) => {
                              const segKey = `${entry.lineNumber}-${seg.fg ?? 'd'}-${seg.text.slice(0, 12)}-${seg.text.length}`
                              return (
                                <span
                                  key={segKey}
                                  className={cn(
                                    seg.fg,
                                    seg.bg,
                                    seg.bold && 'font-semibold',
                                    seg.dim && 'opacity-65',
                                    seg.italic && 'italic',
                                    seg.underline && 'underline',
                                  )}
                                >
                                  {renderHighlightedText(
                                    seg.text,
                                    logQuery.trim(),
                                  )}
                                </span>
                              )
                            })}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className='bg-background max-h-112 overflow-auto p-4'>
              {loadingArtifact ? (
                <div className='text-muted-foreground text-xs'>
                  {t('loadingArtifact')}
                </div>
              ) : !artifactData ? (
                <div className='text-muted-foreground text-xs'>
                  {t('emptyLog')}
                </div>
              ) : artifactData.kind === 'markdown' ? (
                <MarkdownView content={artifactData.content} />
              ) : (
                <pre className='overflow-x-auto rounded-md bg-zinc-950 p-3 font-mono text-xs leading-5 text-zinc-100'>
                  <code>{artifactData.content}</code>
                </pre>
              )}
            </div>
          )}
        </div>
      ) : null}
    </section>
  )
}
