'use client'

import { FolderGit2, GitBranch, Layers, Search, Terminal } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  fetchProjects,
  fetchRunDetail,
  fetchRuns,
  isLiveService,
  type RunStatus,
  StatusBadge,
  StatusIcon,
  type WorkflowRun,
  type WorkflowRunSummary,
  type WorkspaceProject,
  type WorkspaceSource,
} from '@/entities/workflow'
import { LanguageToggle } from '@/features/language'
import { NewProjectDialog } from '@/features/new-project-dialog'
import { ThemeToggle } from '@/features/theme'
import { cn } from '@/shared/lib/cn'
import { formatDuration, formatRelativeTime } from '@/shared/lib/format'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import { Card, CardContent } from '@/shared/ui/card'
import { Empty, EmptyDescription, EmptyTitle } from '@/shared/ui/empty'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/shared/ui/input-group'
import { ScrollArea } from '@/shared/ui/scroll-area'
import { FilterSelect } from '@/shared/ui/select'
import { Separator } from '@/shared/ui/separator'
import { Skeleton } from '@/shared/ui/skeleton'
import { ConsoleShell, type ModuleKey } from '@/widgets/console-shell'
import { PipelineGraph } from '@/widgets/pipeline-graph'
import { StepLogViewer } from '@/widgets/step-log-viewer'
import { TopBar } from '@/widgets/top-bar'
import { RunSummary } from './run-summary'
import './dashboard.css'

const STATUS_FILTERS: Array<RunStatus | 'all'> = [
  'all',
  'running',
  'fail',
  'blocked',
  'queued',
  'canceled',
  'pass',
]
const SOURCE_FILTERS: Array<WorkspaceSource | 'all'> = ['all', 'local', 'demo']

function resetDetailScroll(element: HTMLDivElement | null) {
  const viewport = element?.closest('[data-slot="scroll-area-viewport"]')
  if (viewport) viewport.scrollTop = 0
}

function defaultExpandedSteps(run: WorkflowRun): Record<string, boolean> {
  const expanded: Record<string, boolean> = {}
  let openedAny = false
  for (const step of run.steps) {
    if (
      (step.status === 'running' && !isLiveService(step)) ||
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
  const t = useTranslations('console')
  const [page, setPage] = useState<ModuleKey>('actions')
  const [stepFilter, setStepFilter] = useState('')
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
  const [logFocus, setLogFocus] = useState<{ stage: string } | null>(null)
  const [activeStageKey, setActiveStageKey] = useState<string | null>(null)

  const [refreshing, setRefreshing] = useState(false)
  const [refreshToken, setRefreshToken] = useState(0)
  const [liveEnabled, setLiveEnabled] = useState(true)
  const [sseState, setSseState] = useState<'live' | 'paused' | 'reconnecting'>(
    'live',
  )
  const [newProjectOpen, setNewProjectOpen] = useState(false)

  const selectedRunKeyRef = useRef<string | null>(null)

  const listRequest = useRef(0)
  const loadList = useCallback(async () => {
    const request = ++listRequest.current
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
      if (request !== listRequest.current) return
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
      if (request === listRequest.current) setRefreshing(false)
    }
  }, [selectedProject, statusFilter, sourceFilter, searchQuery])

  useEffect(() => {
    void loadList()
  }, [loadList])

  const detailRequest = useRef(0)
  const loadActiveRun = useCallback(
    async (projectKey: string, runId: string, resetOpen: boolean) => {
      const request = ++detailRequest.current
      try {
        const detail = await fetchRunDetail(projectKey, runId)
        if (request !== detailRequest.current) return
        setActiveRun(detail)
        if (resetOpen) {
          setExpandedSteps(defaultExpandedSteps(detail))
          setActiveStageKey(null)
          setLogFocus(null)
          setStepFilter('')
        }
      } catch {
        if (request === detailRequest.current) setActiveRun(null)
      }
    },
    [],
  )

  useEffect(() => {
    if (!selectedRunRef || refreshToken < 0) {
      setActiveRun(null)
      detailRequest.current++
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

  const handleSelectStage = (stageKey: string, stepId?: string) => {
    if (activeStageKey === stageKey && (stepId ?? '') === stepFilter) {
      setActiveStageKey(null)
      setStepFilter('')
      setLogFocus(null)
      return
    }
    setStepFilter(stepId ?? '')
    setActiveStageKey(stageKey)
    setLogFocus({ stage: stageKey })
    if (!activeRun) return
    const stageSteps = activeRun.steps.filter((s) => s.stage === stageKey)
    if (stageSteps.length === 0) return

    setExpandedSteps((prev) => {
      const next = { ...prev }
      for (const s of stageSteps) next[s.id] = true
      return next
    })

    const firstId = stepId ?? stageSteps[0]?.id
    if (firstId) {
      requestAnimationFrame(() =>
        document.getElementById(`step-${firstId}`)?.scrollIntoView?.({
          behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)')
            .matches
            ? 'instant'
            : 'smooth',
          block: 'start',
        }),
      )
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
    <ConsoleShell
      page={page}
      navigate={setPage}
      workspaceDir={workspaceDir}
      toolbar={
        <TopBar
          sseStatus={sseState}
          refreshing={refreshing}
          onToggleLive={() => setLiveEnabled((v) => !v)}
          onRefresh={() => {
            void loadList()
            setRefreshToken((n) => n + 1)
          }}
          onOpenNewProject={() => setNewProjectOpen(true)}
        />
      }
      history={
        <>
          <div className='border-border space-y-2.5 border-b p-3'>
            {/* Project switcher */}
            <div className='flex items-center gap-2'>
              <FolderGit2 className='text-muted-foreground size-3.5 shrink-0' />
              <FilterSelect
                label={tSidebar('projects')}
                value={selectedProject}
                onChange={setSelectedProject}
                items={[
                  { value: 'all', label: tSidebar('allProjects') },
                  ...projects.map((p) => ({
                    value: p.projectKey,
                    label: `[${tSource(p.source)}] ${p.name} (${p.runCount})`,
                  })),
                ]}
              />
            </div>
            <InputGroup>
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
              <InputGroupInput
                aria-label={tSidebar('searchPlaceholder')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tSidebar('searchPlaceholder')}
                className='md:text-xs'
              />
            </InputGroup>
            <div className='grid grid-cols-2 gap-2'>
              <FilterSelect
                label={t('source')}
                value={sourceFilter}
                onChange={setSourceFilter}
                items={SOURCE_FILTERS.map((value) => ({
                  value,
                  label: tSource(value),
                }))}
              />
              <FilterSelect
                label={t('status')}
                value={statusFilter}
                onChange={setStatusFilter}
                items={STATUS_FILTERS.map((value) => ({
                  value,
                  label:
                    value === 'all'
                      ? `${t('status')} · ${tStatus(value)}`
                      : tStatus(value),
                }))}
              />
            </div>
          </div>
          {/* Runs count */}
          <div className='border-border/70 text-muted-foreground flex items-center justify-between border-b px-3 py-1.5 text-[11px]'>
            <span>{t('history')}</span>
            <span>{tSidebar('runsCount', { count: runs.length })}</span>
          </div>

          {/* Run list */}
          <div className='p-2'>
            {runs.length === 0 ? (
              <Empty className='gap-2 border p-4'>
                <EmptyTitle className='text-xs'>
                  {tSidebar('emptyTitle')}
                </EmptyTitle>
                <EmptyDescription className='text-xs'>
                  {tSidebar('emptyDesc')}
                </EmptyDescription>
              </Empty>
            ) : (
              <div className='space-y-1.5'>
                {runs.map((run) => {
                  const selected =
                    selectedRunRef?.projectKey === run.projectKey &&
                    selectedRunRef?.runId === run.id
                  return (
                    <Button
                      variant='ghost'
                      size='sm'
                      key={`${run.projectKey}::${run.id}`}
                      type='button'
                      data-run=''
                      aria-current={selected ? 'true' : undefined}
                      onClick={() => {
                        if (page !== 'artifacts') setPage('actions')
                        setSelectedRunRef({
                          projectKey: run.projectKey,
                          runId: run.id,
                        })
                      }}
                      className={cn(
                        'flex h-auto w-full flex-col items-stretch gap-1.5 rounded-lg border p-2.5 text-left whitespace-normal transition-all',
                        selected
                          ? 'border-input bg-background shadow-xs'
                          : 'hover:border-border hover:bg-background border-transparent',
                      )}
                    >
                      <div className='flex items-start justify-between gap-2'>
                        <div className='flex min-w-0 items-start gap-2'>
                          <StatusIcon
                            status={run.status}
                            serving={run.serving}
                            className='mt-0.5 size-4'
                          />
                          <span className='text-foreground line-clamp-2 text-xs leading-snug font-medium'>
                            {run.title}
                          </span>
                        </div>
                        <Badge variant='secondary'>
                          {run.source === 'demo'
                            ? tSource('demo')
                            : tSource('local')}
                        </Badge>
                      </div>

                      <div className='text-muted-foreground flex flex-wrap items-center gap-1.5 pl-6 text-[11px]'>
                        <span className='text-foreground/75 truncate font-mono text-[10px]'>
                          {run.projectId}
                        </span>
                        {run.branch ? (
                          <Badge
                            variant='secondary'
                            className='max-w-full font-mono text-[10px]'
                          >
                            <GitBranch className='size-2.5' />
                            <span className='truncate'>{run.branch}</span>
                          </Badge>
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
                    </Button>
                  )
                })}
              </div>
            )}
          </div>
        </>
      }
    >
      <div className='dashboard min-w-0 space-y-5'>
        {page !== 'actions' && (
          <h1 className='text-xl font-semibold'>{t(page)}</h1>
        )}
        {page === 'projects' || page === 'overview' ? (
          <Card className='gap-0 divide-y py-0'>
            {page === 'overview' && (
              <div className='flex flex-wrap gap-6 p-5 text-sm'>
                <span>
                  {tSidebar('projects')} · {projects.length}
                </span>
                <span>
                  {tSidebar('runsCount', {
                    count: projects.reduce((n, p) => n + p.runCount, 0),
                  })}
                </span>
              </div>
            )}
            {projects.map((project) => (
              <Button
                variant='ghost'
                size='sm'
                key={project.projectKey}
                className='hover:bg-muted flex h-auto w-full flex-wrap items-center gap-3 p-5 text-left text-sm whitespace-normal'
                type='button'
                onClick={() => {
                  setSelectedProject(project.projectKey)
                  setSourceFilter('all')
                  setStatusFilter('all')
                  setSearchQuery('')
                  setPage('actions')
                }}
              >
                <FolderGit2 size={16} />
                {project.name}
                <span className='text-muted-foreground mr-auto text-xs'>
                  {tSource(project.source)} ·{' '}
                  {tSidebar('runsCount', { count: project.runCount })}
                </span>
                {project.latestRunStatus && (
                  <StatusBadge
                    status={project.latestRunStatus}
                    serving={project.latestRunServing}
                    label={tStatus(project.latestRunStatus)}
                  />
                )}
              </Button>
            ))}
            <Button
              variant='ghost'
              size='sm'
              type='button'
              className='m-4 rounded-md border px-3 py-2 text-sm'
              onClick={() => setNewProjectOpen(true)}
            >
              + {tSidebar('projects')}
            </Button>
          </Card>
        ) : page === 'cli' ? (
          <section className='space-y-4 text-sm'>
            <p>{t('guide')}</p>
            <ScrollArea
              horizontal
              className='rounded-xl bg-neutral-950 text-neutral-100'
            >
              <pre className='p-5 text-xs leading-7'>{`node scripts/sp-log.mjs init --project sample --run run-01 --title "Verify"
node scripts/sp-log.mjs start --project sample --run run-01 --step tests --stage verify --title "Tests" --tool vitest
node scripts/sp-log.mjs append --project sample --run run-01 --step tests --text "PASS"
node scripts/sp-log.mjs finish --project sample --run run-01 --step tests --status pass --exit-code 0
node scripts/sp-log.mjs run-status --project sample --run run-01 --status pass`}</pre>
            </ScrollArea>
          </section>
        ) : page === 'settings' ? (
          <Card>
            <CardContent className='flex flex-wrap items-center gap-4'>
              <span className='mr-auto break-all'>
                {t('workspace')} · {workspaceDir}
              </span>
              <LanguageToggle />
              <ThemeToggle />
            </CardContent>
          </Card>
        ) : refreshing && !activeRun ? (
          <Skeleton className='h-48 w-full' />
        ) : !activeRun ? (
          <Empty className='min-h-80'>
            <Layers className='text-muted-foreground/50 size-8' />
            <EmptyDescription>{tDetail('selectPrompt')}</EmptyDescription>
          </Empty>
        ) : (
          <div
            key={JSON.stringify([activeRun.projectKey, activeRun.id])}
            ref={resetDetailScroll}
            className='run-detail min-w-0'
          >
            <RunSummary activeRun={activeRun} />
            {page === 'artifacts' ? (
              activeRun.steps.some((step) => step.artifacts.length) ? (
                activeRun.steps
                  .filter((step) => step.artifacts.length)
                  .map((step) => (
                    <StepLogViewer
                      key={JSON.stringify([
                        activeRun.projectKey,
                        activeRun.id,
                        step.id,
                      ])}
                      projectKey={activeRun.projectKey}
                      runId={activeRun.id}
                      step={step}
                      stageLabel={stageLabelMap.get(step.stage) ?? step.stage}
                      expanded={expandedSteps[step.id] !== false}
                      highlighted={false}
                      refreshToken={refreshToken}
                      initialArtifacts
                      onToggle={() =>
                        setExpandedSteps((prev) => ({
                          ...prev,
                          [step.id]: prev[step.id] === false,
                        }))
                      }
                    />
                  ))
              ) : (
                <p>{t('empty')}</p>
              )
            ) : (
              <>
                {activeRun.stages.length > 0 && (
                  <PipelineGraph
                    key={JSON.stringify([activeRun.projectKey, activeRun.id])}
                    steps={activeRun.steps}
                    stages={activeRun.stages}
                    activeStageKey={activeStageKey}
                    onSelectStage={handleSelectStage}
                  />
                )}

                <div className='min-w-0 space-y-2.5'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <h2 className='mr-auto flex items-center gap-2 text-sm font-semibold'>
                      <Terminal size={16} />
                      {tDetail('stepsTitle')} ({activeRun.steps.length})
                    </h2>
                    <FilterSelect
                      className='w-48 max-w-full'
                      label={t('steps')}
                      value={stepFilter}
                      items={[
                        { value: '', label: t('steps') },
                        ...activeRun.steps.map((step, index) => ({
                          value: step.id,
                          label: `${index + 1} · ${step.title}`,
                        })),
                      ]}
                      onChange={(id) => {
                        setStepFilter(id)
                        setActiveStageKey(null)
                        setLogFocus(null)
                        if (id)
                          setExpandedSteps((prev) => ({ ...prev, [id]: true }))
                      }}
                    />
                    <div className='flex items-center gap-2'>
                      <Button
                        variant='ghost'
                        size='sm'
                        type='button'
                        onClick={handleExpandAll}
                        className='text-muted-foreground hover:text-foreground text-xs transition-colors'
                      >
                        {tDetail('expandAll')}
                      </Button>
                      <Separator orientation='vertical' className='h-4!' />
                      <Button
                        variant='ghost'
                        size='sm'
                        type='button'
                        onClick={handleCollapseAll}
                        className='text-muted-foreground hover:text-foreground text-xs transition-colors'
                      >
                        {tDetail('collapseAll')}
                      </Button>
                    </div>
                  </div>

                  {activeRun.steps.length === 0 ? (
                    <Empty className='border'>
                      <EmptyDescription>{tDetail('noSteps')}</EmptyDescription>
                    </Empty>
                  ) : (
                    <div className='space-y-2'>
                      {activeRun.steps
                        .filter((step) => !stepFilter || step.id === stepFilter)
                        .map((step) => (
                          <StepLogViewer
                            key={JSON.stringify([
                              activeRun.projectKey,
                              activeRun.id,
                              step.id,
                            ])}
                            projectKey={activeRun.projectKey}
                            runId={activeRun.id}
                            step={step}
                            stageLabel={
                              stageLabelMap.get(step.stage) ??
                              step.stageLabel ??
                              step.stage
                            }
                            expanded={Boolean(expandedSteps[step.id])}
                            logFocus={
                              logFocus?.stage === step.stage ? logFocus : null
                            }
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
              </>
            )}
          </div>
        )}
      </div>

      <NewProjectDialog
        open={newProjectOpen}
        workspaceDir={workspaceDir}
        onClose={() => setNewProjectOpen(false)}
        onCreated={(project) => {
          setSelectedProject(project.projectKey)
          setPage('actions')
          setSourceFilter('all')
          setStatusFilter('all')
          setSearchQuery('')
        }}
      />
    </ConsoleShell>
  )
}
