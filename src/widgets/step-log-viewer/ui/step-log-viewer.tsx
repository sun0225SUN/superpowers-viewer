'use client'

import {
  ChevronRight,
  Download,
  FileText,
  GitCommitHorizontal,
  Search,
  SquareTerminal,
  Terminal,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  type ArtifactPayload,
  fetchArtifact,
  fetchStepLog,
  isLiveService,
  StatusIcon,
  type StepLogPayload,
  type WorkflowStep,
} from '@/entities/workflow'
import { parseAnsiLine, stripAnsi } from '@/shared/lib/ansi'
import { cn } from '@/shared/lib/cn'
import { formatDuration } from '@/shared/lib/format'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import { Card } from '@/shared/ui/card'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/shared/ui/collapsible'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/shared/ui/input-group'
import { Label } from '@/shared/ui/label'
import { MarkdownView } from '@/shared/ui/markdown-view'
import { ScrollArea } from '@/shared/ui/scroll-area'
import { FilterSelect } from '@/shared/ui/select'
import { Separator } from '@/shared/ui/separator'
import { Skeleton } from '@/shared/ui/skeleton'
import { Switch } from '@/shared/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui/tooltip'
import { CopyButton } from './copy-button'
import { StepTerminalView } from './step-terminal-view'
import './step-log-viewer.css'

interface StepLogViewerProps {
  logFocus?: { stage: string } | null
  initialArtifacts?: boolean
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
  logFocus,
  initialArtifacts,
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
  const status = useTranslations('status')
  const serving = isLiveService(step)
  const otty = useTranslations('otty')
  const sessionT = useTranslations('session')
  const [selectedTab, setActiveTab] = useState<
    'logs' | 'artifacts' | 'terminal'
  >(initialArtifacts ? 'artifacts' : 'logs')
  const hasTerminal = Boolean(step.ottyPaneId || step.agentSession)
  const activeTab =
    selectedTab === 'terminal' && !hasTerminal ? 'logs' : selectedTab
  useEffect(() => {
    if (logFocus) setActiveTab('logs')
  }, [logFocus])
  const [{ logData, firstAdded }, setSnapshot] = useState<{
    logData: StepLogPayload | null
    firstAdded: number | null
  }>({ logData: null, firstAdded: null })
  const [loadingLog, setLoadingLog] = useState(false)
  const [logQuery, setLogQuery] = useState('')
  const [wrapLines, setWrapLines] = useState(false)
  const [liveTail, setLiveTail] = useState(step.status === 'running' || serving)

  const [requestedPath, setSelectedArtifactPath] = useState<string | null>(
    step.artifacts[0]?.path ?? null,
  )
  const selectedArtifactPath =
    step.artifacts.find((item) => item.path === requestedPath)?.path ??
    step.artifacts[0]?.path
  const [artifactData, setArtifactData] = useState<ArtifactPayload | null>(null)
  const [loadingArtifact, setLoadingArtifact] = useState(false)

  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (activeTab !== 'logs' || !expanded || refreshToken < 0) return
    let active = true
    setLoadingLog(true)
    fetchStepLog(projectKey, runId, step.id)
      .then((payload) => {
        if (active)
          setSnapshot(({ logData }) => {
            const previous = logData?.lines
            const start = previous?.length
              ? previous.length - Number(previous.at(-1) === '')
              : 0
            const appended =
              previous &&
              logData.offset === payload.offset &&
              payload.lines.length > start &&
              previous.every(
                (line, i) => i === start || line === payload.lines[i],
              ) &&
              payload.lines.slice(start).some(Boolean)
            return { logData: payload, firstAdded: appended ? start : null }
          })
      })
      .catch(() => {
        if (active) setSnapshot({ logData: null, firstAdded: null })
      })
      .finally(() => {
        if (active) setLoadingLog(false)
      })
    return () => {
      active = false
    }
  }, [activeTab, expanded, refreshToken, projectKey, runId, step.id])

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

  useEffect(() => {
    if (firstAdded === null) return
    const clear = () => setSnapshot((prev) => ({ ...prev, firstAdded: null }))
    if (!liveTail || !expanded || activeTab !== 'logs' || logQuery) {
      clear()
      return
    }
    const timer = setTimeout(clear, 900)
    return () => clearTimeout(timer)
  }, [firstAdded, liveTail, expanded, activeTab, logQuery])

  const tail = activeTab === 'logs' && expanded && liveTail ? logData : null
  useEffect(() => {
    if (tail && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [tail])

  const filteredLines = useMemo(() => {
    const lines = logData?.lines ?? []
    const q = logQuery.trim().toLowerCase()
    return lines
      .map((line, index) => ({
        lineNumber: (logData?.offset ?? 0) + index + 1,
        index,
        raw: line,
        plain: stripAnsi(line),
      }))
      .filter((entry) => (!q ? true : entry.plain.toLowerCase().includes(q)))
  }, [logData, logQuery])

  const handleDownload = () => {
    const text = (logData?.lines ?? []).join('\n')
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${runId}-${step.id}.log`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Collapsible
      open={expanded}
      onOpenChange={onToggle}
      render={<Card />}
      id={`step-${step.id}`}
      data-stage={step.stage}
      className={cn(
        'scroll-mt-4 gap-0 py-0 shadow-xs transition-colors',
        highlighted && 'border-foreground/50 ring-foreground/10 ring-2',
      )}
    >
      <CollapsibleTrigger className='hover:bg-muted/40 flex w-full items-start justify-between gap-3 px-3.5 py-2.5 text-left transition-colors'>
        <div className='flex min-w-0 flex-1 items-start gap-2.5'>
          <span className='text-muted-foreground mt-0.5'>
            <ChevronRight className='step-chevron size-4' />
          </span>
          <StatusIcon
            serving={serving}
            status={step.status}
            className='mt-0.5 size-4'
          />
          <div className='min-w-0 flex-1'>
            <div className='flex flex-wrap items-center gap-1.5'>
              <span className='text-foreground text-sm font-medium'>
                {step.title}
              </span>
              {step.ottyPaneId ? (
                <Badge variant='secondary'>
                  <SquareTerminal />
                  Otty
                  {(step.status === 'running' || serving) && (
                    <>
                      <span className='live-indicator size-1.5 rounded-full bg-emerald-500' />
                      {otty('live')}
                    </>
                  )}
                </Badge>
              ) : step.agentSession ? (
                <Badge variant='secondary'>
                  <SquareTerminal />
                  {sessionT('history')}
                </Badge>
              ) : null}
              <Badge
                variant='outline'
                className='border-border bg-muted/60 text-muted-foreground rounded border px-1.5 py-0.5 font-mono text-[10px]'
              >
                {stageLabel}
              </Badge>
              {step.tool ? (
                <Badge
                  variant='outline'
                  className='border-border/80 bg-background text-foreground/80 rounded border px-1.5 py-0.5 font-mono text-[10px]'
                >
                  {step.tool}
                </Badge>
              ) : null}
              {step.exitCode !== null && step.exitCode !== undefined ? (
                <Badge
                  variant='outline'
                  className={cn(
                    'rounded px-1.5 py-0.5 font-mono text-[10px]',
                    step.exitCode === 0
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                      : 'bg-red-500/15 text-red-700 dark:text-red-400',
                  )}
                >
                  {t('exitCode', { code: step.exitCode })}
                </Badge>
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
            <Badge
              variant='outline'
              className='border-border bg-muted/50 text-muted-foreground hidden items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] sm:inline-flex'
            >
              <FileText className='size-3' />
              {step.artifacts.length}
            </Badge>
          ) : null}
          <span className='text-muted-foreground font-mono text-xs'>
            {serving ? (
              <span className='font-sans text-emerald-700 dark:text-emerald-400'>
                {status(step.status === 'pass' ? 'ready' : 'running')}
              </span>
            ) : (
              formatDuration(step.durationMs)
            )}
          </span>
        </div>
      </CollapsibleTrigger>
      <CollapsibleContent className='step-panel'>
        <div>
          <Separator />
          <Tabs
            value={activeTab}
            onValueChange={(value) =>
              setActiveTab(
                value === 'terminal' || value === 'artifacts' ? value : 'logs',
              )
            }
            className='gap-0'
          >
            <div className='flex flex-wrap items-center justify-between gap-2 px-3 py-2'>
              <TabsList className='max-w-full **:data-[slot=tabs-trigger]:max-sm:px-1 [&_svg]:max-sm:hidden'>
                <TabsTrigger value='logs'>
                  <Terminal />
                  {t('logsTab')}
                </TabsTrigger>
                {step.artifacts.length > 0 && (
                  <TabsTrigger value='artifacts'>
                    <FileText />
                    {t('artifactsTab', { count: step.artifacts.length })}
                  </TabsTrigger>
                )}
                {hasTerminal && (
                  <TabsTrigger value='terminal'>
                    <SquareTerminal />
                    {step.ottyPaneId ? otty('tab') : sessionT('history')}
                  </TabsTrigger>
                )}
              </TabsList>
              {activeTab === 'logs' ? (
                <div className='flex flex-auto flex-wrap items-center justify-end gap-3'>
                  <InputGroup className='min-w-36 flex-1 sm:max-w-80'>
                    <InputGroupAddon>
                      <Search />
                    </InputGroupAddon>
                    <InputGroupInput
                      aria-label={t('searchLogs')}
                      value={logQuery}
                      onChange={(e) => setLogQuery(e.target.value)}
                      placeholder={t('searchLogs')}
                      className='md:text-xs'
                    />
                    {logQuery.trim() && (
                      <InputGroupAddon align='inline-end' className='text-xs'>
                        {t('matches', { count: filteredLines.length })}
                      </InputGroupAddon>
                    )}
                  </InputGroup>
                  <Label className='gap-1.5 text-xs'>
                    <Switch
                      size='sm'
                      checked={wrapLines}
                      onCheckedChange={setWrapLines}
                      aria-label={t('wrap')}
                    />
                    {t('wrap')}
                  </Label>
                  <Label className='gap-1.5 text-xs'>
                    <Switch
                      size='sm'
                      checked={liveTail}
                      onCheckedChange={setLiveTail}
                      aria-label={t('liveTail')}
                    />
                    {t('liveTail')}
                  </Label>
                  <Separator orientation='vertical' className='h-4!' />
                  <div className='flex gap-1'>
                    <CopyButton
                      label={t('copy')}
                      getText={logData ? () => logData.lines.join('\n') : null}
                    />
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            variant='ghost'
                            size='icon-sm'
                            disabled={!logData}
                            onClick={handleDownload}
                            aria-label={t('download')}
                          />
                        }
                      >
                        <Download />
                      </TooltipTrigger>
                      <TooltipContent>{t('download')}</TooltipContent>
                    </Tooltip>
                  </div>
                </div>
              ) : (
                activeTab === 'artifacts' && (
                  <FilterSelect
                    className='max-w-64'
                    label={t('artifactsTab', { count: step.artifacts.length })}
                    value={selectedArtifactPath ?? ''}
                    items={step.artifacts.map((item) => ({
                      value: item.path,
                      label: item.name,
                    }))}
                    onChange={setSelectedArtifactPath}
                  />
                )
              )}
            </div>
            <Separator />
            {hasTerminal && (
              <TabsContent value='terminal'>
                {activeTab === 'terminal' && (
                  <StepTerminalView
                    active={expanded}
                    key={step.ottyPaneId ?? step.agentSession?.id}
                    paneId={step.ottyPaneId}
                    tabId={step.ottyTabId}
                    session={step.agentSession}
                  />
                )}
              </TabsContent>
            )}
            <TabsContent value='logs'>
              <div className='bg-neutral-950 text-neutral-100'>
                {logData?.truncated ? (
                  <div className='border-b border-amber-500/30 bg-amber-950/50 px-3 py-1.5 font-mono text-[11px] text-amber-200'>
                    {t('truncatedBanner', {
                      bytes: logData.byteSize.toLocaleString(),
                    })}
                  </div>
                ) : null}

                <ScrollArea
                  horizontal={!wrapLines}
                  viewportRef={scrollRef}
                  viewportClassName='max-h-96 py-4 pr-3 font-mono text-[13px] leading-6'
                >
                  {loadingLog && !logData ? (
                    <div className='px-2 py-4 text-zinc-400'>
                      <Skeleton className='mb-2 h-3 w-2/3' />
                      {t('loadingLog')}
                    </div>
                  ) : filteredLines.length === 0 ? (
                    <div className='px-2 py-4 text-zinc-500'>
                      {t('emptyLog')}
                    </div>
                  ) : (
                    <div className={wrapLines ? 'w-full' : 'min-w-max'}>
                      {filteredLines.map((entry) => {
                        const segments = parseAnsiLine(
                          logQuery.trim() ? entry.plain : entry.raw,
                        )
                        let offset = 0
                        return (
                          <div
                            key={entry.lineNumber}
                            className={cn(
                              'flex gap-3 rounded-xs px-1.5 hover:bg-zinc-900/90',
                              firstAdded !== null &&
                                entry.index >= firstAdded &&
                                entry.raw !== '' &&
                                liveTail &&
                                !logQuery &&
                                'log-addition',
                            )}
                          >
                            <span className='w-11 shrink-0 border-r border-zinc-800 pr-3 text-right text-zinc-400 select-none'>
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
                                const segKey = offset
                                offset += seg.text.length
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
                </ScrollArea>
              </div>
            </TabsContent>
            <TabsContent value='artifacts'>
              <ScrollArea horizontal viewportClassName='max-h-112 p-4'>
                {loadingArtifact ? (
                  <div className='text-muted-foreground text-xs'>
                    <Skeleton className='mb-2 h-5 w-1/2' />
                    {t('loadingArtifact')}
                  </div>
                ) : !artifactData ? (
                  <div className='text-muted-foreground text-xs'>
                    {t('emptyLog')}
                  </div>
                ) : artifactData.kind === 'markdown' ? (
                  <div className='mx-auto max-w-3xl py-3'>
                    <MarkdownView content={artifactData.content} />
                  </div>
                ) : artifactData.kind === 'diff' ? (
                  <Diff content={artifactData.content} />
                ) : (
                  <pre className='overflow-x-auto rounded-md bg-zinc-950 p-3 font-mono text-xs leading-5 text-zinc-100'>
                    <code>{artifactData.content}</code>
                  </pre>
                )}
              </ScrollArea>
            </TabsContent>
          </Tabs>
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

function Diff({ content }: { content: string }) {
  let offset = 0
  return (
    <pre className='min-w-max font-mono text-xs leading-6'>
      {content.split('\n').map((line, index) => {
        const key = offset
        offset += line.length + 1
        return (
          <span
            key={key}
            className={cn(
              'block pr-4',
              line.startsWith('@@')
                ? 'bg-muted text-muted-foreground'
                : line.startsWith('+')
                  ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                  : line.startsWith('-')
                    ? 'bg-red-500/10 text-red-800 dark:text-red-300'
                    : '',
            )}
          >
            <span className='text-muted-foreground mr-4 inline-block w-10 text-right select-none'>
              {index + 1}
            </span>
            {line}
          </span>
        )
      })}
    </pre>
  )
}
