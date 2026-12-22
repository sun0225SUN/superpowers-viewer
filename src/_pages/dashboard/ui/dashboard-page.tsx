'use client'

import {
  Clock,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  Layers,
  Search,
  Sparkles,
  User,
} from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  fetchProjects,
  fetchRunDetail,
  fetchRuns,
  type RunStatus,
  StatusBadge,
  StatusIcon,
  type WorkflowRun,
  type WorkflowRunSummary,
  type WorkspaceProject,
  type WorkspaceSource,
} from '@/entities/workflow'
import { NewProjectDialog } from '@/features/new-project-dialog'
import { cn } from '@/shared/lib/cn'
import { formatDuration, formatRelativeTime } from '@/shared/lib/format'
import { PipelineGraph } from '@/widgets/pipeline-graph'
import { StepLogViewer } from '@/widgets/step-log-viewer'
import { TopBar } from '@/widgets/top-bar'

const STATUS_FILTERS: Array<RunStatus | 'all'> = [
  'all',
  'running',
  'fail',
  'blocked',
  'pass',
]
const SOURCE_FILTERS: Array<WorkspaceSource | 'all'> = ['all', 'local', 'demo']

function defaultExpandedSteps(run: WorkflowRun): Record<string, boolean> {
  const expanded: Record<string, boolean> = {}
  let openedAny = false
  for (const step of run.steps) {
    if (
      step.status === 'running' ||
      step.status === 'fail' ||
      step.status === 'blocked'
    ) {
      expanded[step.id] = true
      openedAny = true
    }
  }
  if (!openedAny && run.steps.length > 0) {
    const last = run.steps.at(-1)
    if (last) expanded[last.id] = true
  }
  return expanded
}

export function DashboardPage() {
  const locale = useLocale()
  const tStatus = useTranslations('status')
  const tSource = useTranslations('source')
  const tSidebar = useTranslations('sidebar')
  const tDetail = useTranslations('detail')

  const [workspaceDir, setWorkspaceDir] = useState('')
  const [projects, setProjects] = useState<WorkspaceProject[]>([])
  const [runs, setRuns] = useState<WorkflowRunSummary[]>([])
  const [selectedProject, setSelectedProject] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<RunStatus | 'all'>('all')
  const [sourceFilter, setSourceFilter] = useState<WorkspaceSource | 'all'>(
    'all',
  )
  const [searchQuery, setSearchQuery] = useState('')

  const [selectedRunRef, setSelectedRunRef] = useState<{
    projectKey: string
    runId: string
  } | null>(null)
  const [activeRun, setActiveRun] = useState<WorkflowRun | null>(null)
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>(
    {},
  )
  const [activeStageKey, setActiveStageKey] = useState<string | null>(null)

  const [refreshing, setRefreshing] = useState(false)
  const [refreshToken, setRefreshToken] = useState(0)
  const [liveEnabled, setLiveEnabled] = useState(true)
  const [sseState, setSseState] = useState<'live' | 'paused' | 'reconnecting'>(
    'live',
  )
  const [newProjectOpen, setNewProjectOpen] = useState(false)

  const selectedRunKeyRef = useRef<string | null>(null)

  const loadList = useCallback(async () => {
    setRefreshing(true)
    try {
      const [projRes, runsRes] = await Promise.all([
        fetchProjects(),
        fetchRuns({
          project: selectedProject,
          status: statusFilter,
          source: sourceFilter,
          q: searchQuery,
        }),
      ])
      setWorkspaceDir(projRes.workspaceDir)
      setProjects(projRes.projects)
      setRuns(runsRes.runs)

      setSelectedRunRef((current) => {
        if (
          current &&
          runsRes.runs.some(
            (r) =>
              r.projectKey === current.projectKey && r.id === current.runId,
          )
        ) {
          return current
        }
        const first = runsRes.runs[0]
        return first ? { projectKey: first.projectKey, runId: first.id } : null
      })
    } finally {
      setRefreshing(false)
    }
  }, [selectedProject, statusFilter, sourceFilter, searchQuery])

  useEffect(() => {
    void loadList()
  }, [loadList])

  const loadActiveRun = useCallback(
    async (projectKey: string, runId: string, resetOpen: boolean) => {
      try {
        const detail = await fetchRunDetail(projectKey, runId)
        setActiveRun(detail)
        if (resetOpen) {
          setExpandedSteps(defaultExpandedSteps(detail))
          setActiveStageKey(null)
        }
      } catch {
        setActiveRun(null)
      }
    },
    [],
  )

  useEffect(() => {
    if (!selectedRunRef || refreshToken < 0) {
      setActiveRun(null)
      selectedRunKeyRef.current = null
      return
    }
    const nextKey = `${selectedRunRef.projectKey}::${selectedRunRef.runId}`
    const isNewSelection = selectedRunKeyRef.current !== nextKey
    selectedRunKeyRef.current = nextKey
    void loadActiveRun(
      selectedRunRef.projectKey,
      selectedRunRef.runId,
      isNewSelection,
    )
  }, [selectedRunRef, loadActiveRun, refreshToken])

  // SSE live updates for local workspace changes
  useEffect(() => {
    if (!liveEnabled) {
      setSseState('paused')
      return
    }
    if (typeof EventSource === 'undefined') {
      setSseState('paused')
      return
    }

    const source = new EventSource('/api/events')
    source.addEventListener('connected', () => setSseState('live'))
    source.addEventListener('change', () => {
      void loadList()
      setRefreshToken((n) => n + 1)
    })
    source.onerror = () => {
      setSseState('reconnecting')
    }

    return () => {
      source.close()
    }
  }, [liveEnabled, loadList])

  const stageLabelMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const stage of activeRun?.stages ?? []) {
      map.set(stage.key, stage.label)
    }
    return map
  }, [activeRun])

  const handleSelectStage = (stageKey: string) => {
    setActiveStageKey(stageKey)
    if (!activeRun) return
    const stageSteps = activeRun.steps.filter((s) => s.stage === stageKey)
    if (stageSteps.length === 0) return

    setExpandedSteps((prev) => {
      const next = { ...prev }
      for (const s of stageSteps) next[s.id] = true
      return next
    })

    const firstId = stageSteps[0]?.id
    if (firstId) {
      document.getElementById(`step-${firstId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      })
    }
  }

  const handleExpandAll = () => {
    if (!activeRun) return
    const next: Record<string, boolean> = {}
    for (const s of activeRun.steps) next[s.id] = true
    setExpandedSteps(next)
  }

  const handleCollapseAll = () => {
    setExpandedSteps({})
  }

  return (
    <div className='bg-background flex min-h-svh flex-col'>
      <TopBar
        workspaceDir={workspaceDir}
        sseStatus={sseState}
        refreshing={refreshing}
        onToggleLive={() => setLiveEnabled((v) => !v)}
        onRefresh={() => {
          void loadList()
          setRefreshToken((n) => n + 1)
        }}
        onOpenNewProject={() => setNewProjectOpen(true)}
      />

      <div className='grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)]'>
        {/* Left Sidebar: Projects + Filters + Runs */}
        <aside className='border-border bg-muted/15 flex flex-col border-b lg:h-[calc(100svh-3.25rem)] lg:border-r lg:border-b-0'>
          <div className='border-border space-y-2.5 border-b p-3'>
            {/* Project switcher */}
            <div className='flex items-center gap-2'>
              <FolderGit2 className='text-muted-foreground size-3.5 shrink-0' />
              <select
                aria-label={tSidebar('projects')}
                value={selectedProject}
                onChange={(e) => setSelectedProject(e.target.value)}
                className='border-input bg-background focus:border-ring h-8 flex-1 rounded-md border px-2 text-xs outline-none'
              >
                <option value='all'>{tSidebar('allProjects')}</option>
                {projects.map((p) => (
                  <option key={p.projectKey} value={p.projectKey}>
                    [{p.source === 'demo' ? tSource('demo') : tSource('local')}]{' '}
                    {p.name} ({p.runCount})
                  </option>
                ))}
              </select>
            </div>

            {/* Search */}
            <div className='relative'>
              <Search className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2' />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tSidebar('searchPlaceholder')}
                className='border-input bg-background focus:border-ring h-8 w-full rounded-md border pr-2.5 pl-8 text-xs outline-none'
              />
            </div>

            {/* Source filter */}
            <div className='flex items-center gap-1'>
              {SOURCE_FILTERS.map((src) => (
                <button
                  key={src}
                  type='button'
                  onClick={() => setSourceFilter(src)}
                  className={cn(
                    'flex-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors',
                    sourceFilter === src
                      ? 'border-foreground/30 bg-foreground text-background'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground',
                  )}
                >
                  {tSource(src)}
                </button>
              ))}
            </div>

            {/* Status filter chips */}
            <div className='flex flex-wrap gap-1'>
              {STATUS_FILTERS.map((st) => (
                <button
                  key={st}
                  type='button'
                  onClick={() => setStatusFilter(st)}
                  className={cn(
                    'rounded-full border px-2.5 py-0.5 text-[11px] transition-colors',
                    statusFilter === st
                      ? 'border-primary/40 bg-primary/10 text-foreground font-medium'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground',
                  )}
                >
                  {tStatus(st)}
                </button>
              ))}
            </div>
          </div>

          {/* Runs count */}
          <div className='border-border/70 text-muted-foreground flex items-center justify-between border-b px-3 py-1.5 text-[11px]'>
            <span>{tSidebar('runsCount', { count: runs.length })}</span>
          </div>

          {/* Run list */}
          <div className='flex-1 overflow-y-auto p-2'>
            {runs.length === 0 ? (
              <div className='border-border rounded-lg border border-dashed p-4 text-center'>
                <p className='text-foreground text-xs font-medium'>
                  {tSidebar('emptyTitle')}
                </p>
                <p className='text-muted-foreground mt-1 text-xs leading-relaxed'>
                  {tSidebar('emptyDesc')}
                </p>
              </div>
            ) : (
              <div className='space-y-1.5'>
                {runs.map((run) => {
                  const selected =
                    selectedRunRef?.projectKey === run.projectKey &&
                    selectedRunRef?.runId === run.id
                  return (
                    <button
                      key={`${run.projectKey}::${run.id}`}
                      type='button'
                      onClick={() =>
                        setSelectedRunRef({
                          projectKey: run.projectKey,
                          runId: run.id,
                        })
                      }
                      className={cn(
                        'flex w-full flex-col gap-1.5 rounded-lg border p-2.5 text-left transition-all',
                        selected
                          ? 'border-primary/45 bg-card ring-primary/20 shadow-xs ring-1'
                          : 'bg-card/50 hover:border-border hover:bg-card border-transparent',
                      )}
                    >
                      <div className='flex items-start justify-between gap-2'>
                        <div className='flex min-w-0 items-start gap-2'>
                          <StatusIcon
                            status={run.status}
                            className='mt-0.5 size-4'
                          />
                          <span className='text-foreground line-clamp-2 text-xs leading-snug font-medium'>
                            {run.title}
                          </span>
                        </div>
                        <span
                          className={cn(
                            'shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px]',
                            run.source === 'demo'
                              ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
                          )}
                        >
                          {run.source === 'demo'
                            ? tSource('demo')
                            : tSource('local')}
                        </span>
                      </div>

                      <div className='text-muted-foreground flex flex-wrap items-center gap-1.5 pl-6 text-[11px]'>
                        <span className='text-foreground/75 truncate font-mono text-[10px]'>
                          {run.projectId}
                        </span>
                        {run.branch ? (
                          <span className='bg-muted py-0.2 inline-flex items-center gap-0.5 rounded px-1.5 font-mono text-[10px]'>
                            <GitBranch className='size-2.5' />
                            {run.branch}
                          </span>
                        ) : null}
                      </div>

                      <div className='text-muted-foreground flex items-center justify-between pl-6 font-mono text-[10px]'>
                        <span>
                          {tSidebar('stepsProgress', {
                            passed: run.passedStepCount,
                            total: run.stepCount,
                          })}
                        </span>
                        <div className='flex items-center gap-2'>
                          <span>{formatDuration(run.durationMs)}</span>
                          <span>
                            {formatRelativeTime(run.updatedAt, locale)}
                          </span>
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </aside>

        {/* Right Main Pane: Run Detail + Pipeline Graph + Step Build Logs */}
        <main className='min-w-0 overflow-y-auto lg:h-[calc(100svh-3.25rem)]'>
          {!activeRun ? (
            <div className='flex h-full min-h-80 flex-col items-center justify-center p-8 text-center'>
              <Layers className='text-muted-foreground/50 size-8' />
              <p className='text-muted-foreground mt-3 max-w-md text-sm'>
                {tDetail('selectPrompt')}
              </p>
            </div>
          ) : (
            <div className='mx-auto max-w-5xl space-y-5 p-4 sm:p-6'>
              {/* Run Header */}
              <div className='border-border bg-card space-y-3 rounded-xl border p-4'>
                <div className='flex flex-wrap items-start justify-between gap-3'>
                  <div className='min-w-0 space-y-1.5'>
                    <div className='flex flex-wrap items-center gap-2'>
                      <StatusBadge
                        status={activeRun.status}
                        label={tStatus(activeRun.status)}
                      />
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px]',
                          activeRun.source === 'demo'
                            ? 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300'
                            : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
                        )}
                      >
                        {activeRun.source === 'demo' ? (
                          <Sparkles className='size-3' />
                        ) : null}
                        {activeRun.source === 'demo'
                          ? tSource('demo')
                          : tSource('local')}
                      </span>
                      <span className='text-muted-foreground font-mono text-xs'>
                        {activeRun.projectName} / {activeRun.id}
                      </span>
                    </div>
                    <h1 className='text-foreground text-lg font-semibold tracking-tight'>
                      {activeRun.title}
                    </h1>
                  </div>

                  <div className='text-muted-foreground flex items-center gap-2 font-mono text-xs'>
                    <Clock className='size-3.5' />
                    <span>{formatDuration(activeRun.durationMs)}</span>
                  </div>
                </div>

                {/* Metadata Pills */}
                <div className='text-muted-foreground flex flex-wrap items-center gap-2 text-xs'>
                  {activeRun.branch ? (
                    <span className='border-border bg-muted/40 inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px]'>
                      <GitBranch className='size-3' />
                      {activeRun.branch}
                    </span>
                  ) : null}
                  {activeRun.commitRange ? (
                    <span className='border-border bg-muted/40 inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px]'>
                      <GitCommitHorizontal className='size-3' />
                      {activeRun.commitRange}
                    </span>
                  ) : null}
                  {activeRun.actor ? (
                    <span className='border-border bg-muted/40 inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px]'>
                      <User className='size-3' />
                      {activeRun.actor}
                    </span>
                  ) : null}
                  {activeRun.worktree ? (
                    <span className='border-border bg-muted/40 rounded-md border px-2 py-0.5 font-mono text-[11px]'>
                      {activeRun.worktree}
                    </span>
                  ) : null}
                  {activeRun.tags.map((tag) => (
                    <span
                      key={tag}
                      className='border-border/80 bg-background rounded-full border px-2 py-0.5 font-mono text-[10px]'
                    >
                      #{tag}
                    </span>
                  ))}
                </div>

                {/* Outcome Summary */}
                {activeRun.summary ? (
                  <div className='border-border/80 bg-muted/35 text-foreground/90 rounded-lg border px-3 py-2 text-xs leading-relaxed'>
                    {activeRun.summary}
                  </div>
                ) : null}
              </div>

              {/* Pipeline Stages */}
              {activeRun.stages.length > 0 ? (
                <div className='space-y-2'>
                  <h2 className='text-muted-foreground text-xs font-semibold tracking-wider uppercase'>
                    {tDetail('pipelineStages')}
                  </h2>
                  <PipelineGraph
                    stages={activeRun.stages}
                    activeStageKey={activeStageKey}
                    onSelectStage={handleSelectStage}
                  />
                </div>
              ) : null}

              {/* Step Build Logs */}
              <div className='space-y-2.5'>
                <div className='flex items-center justify-between gap-2'>
                  <h2 className='text-muted-foreground text-xs font-semibold tracking-wider uppercase'>
                    {tDetail('stepsTitle')} ({activeRun.steps.length})
                  </h2>
                  <div className='flex items-center gap-2'>
                    <button
                      type='button'
                      onClick={handleExpandAll}
                      className='text-muted-foreground hover:text-foreground text-xs transition-colors'
                    >
                      {tDetail('expandAll')}
                    </button>
                    <span className='text-border'>·</span>
                    <button
                      type='button'
                      onClick={handleCollapseAll}
                      className='text-muted-foreground hover:text-foreground text-xs transition-colors'
                    >
                      {tDetail('collapseAll')}
                    </button>
                  </div>
                </div>

                {activeRun.steps.length === 0 ? (
                  <div className='border-border text-muted-foreground rounded-lg border border-dashed p-6 text-center text-xs'>
                    {tDetail('noSteps')}
                  </div>
                ) : (
                  <div className='space-y-2'>
                    {activeRun.steps.map((step) => (
                      <StepLogViewer
                        key={step.id}
                        projectKey={activeRun.projectKey}
                        runId={activeRun.id}
                        step={step}
                        stageLabel={
                          stageLabelMap.get(step.stage) ??
                          step.stageLabel ??
                          step.stage
                        }
                        expanded={Boolean(expandedSteps[step.id])}
                        highlighted={activeStageKey === step.stage}
                        refreshToken={refreshToken}
                        onToggle={() =>
                          setExpandedSteps((prev) => ({
                            ...prev,
                            [step.id]: !prev[step.id],
                          }))
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      <NewProjectDialog
        open={newProjectOpen}
        workspaceDir={workspaceDir}
        onClose={() => setNewProjectOpen(false)}
        onCreated={(project) => {
          setSelectedProject(project.projectKey)
          void loadList()
        }}
      />
    </div>
  )
}
