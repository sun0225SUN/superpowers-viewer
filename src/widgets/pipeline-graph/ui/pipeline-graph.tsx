'use client'

import { ChevronDown, Workflow } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useId, useState } from 'react'
import {
  isLiveService,
  type PipelineStageNode,
  StatusIcon,
  type WorkflowStep,
} from '@/entities/workflow'
import { formatDuration } from '@/shared/lib/format'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import { Card, CardHeader, CardTitle } from '@/shared/ui/card'
import { ScrollArea } from '@/shared/ui/scroll-area'
import { TooltipButton } from '@/shared/ui/tooltip'
import './graph.css'

interface PipelineGraphProps {
  stages: PipelineStageNode[]
  steps: WorkflowStep[]
  activeStageKey: string | null
  onSelectStage: (stageKey: string, stepId?: string) => void
}

export function PipelineGraph({
  stages,
  steps,
  activeStageKey,
  onSelectStage,
}: PipelineGraphProps) {
  const detail = useTranslations('detail')
  const status = useTranslations('status')
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const completed = stages.filter(
    (stage) => stage.status === 'pass' || isLiveService(stage),
  ).length
  const progress = detail('stageProgress', { completed, total: stages.length })
  return (
    <Card className='pipeline min-w-0 gap-0 py-0 shadow-xs'>
      <CardHeader className='gap-3 border-b py-3'>
        <div className='flex items-center gap-2'>
          <Workflow size={16} aria-hidden />
          <CardTitle className='mr-auto text-sm'>
            {detail('pipelineStages')}
          </CardTitle>
          <span
            className='text-muted-foreground font-mono text-xs'
            title={progress}
          >
            {completed}/{stages.length}
          </span>
          <Button
            variant='ghost'
            size='icon-sm'
            className='pipeline-toggle'
            aria-label={detail('toggleStages')}
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen(!open)}
          >
            <ChevronDown />
          </Button>
        </div>
        <div
          className='flex gap-1'
          role='progressbar'
          aria-label={progress}
          aria-valuenow={completed}
          aria-valuemax={stages.length}
        >
          {stages.map((stage) => (
            <span
              key={stage.key}
              className='stage-progress'
              data-status={isLiveService(stage) ? 'pass' : stage.status}
            />
          ))}
        </div>
      </CardHeader>
      <ScrollArea
        id={listId}
        data-expanded={open}
        className='pipeline-body'
        viewportClassName='pipeline-viewport'
      >
        <ol className='pipeline-list'>
          {stages.map((stage, index) => {
            const group = steps.filter((step) => step.stage === stage.key)
            const showSteps = expanded[stage.key] ?? group.length > 1
            const selected = stage.key === activeStageKey
            const serving = isLiveService(stage)
            const stateLabel = status(
              serving && stage.status === 'pass' ? 'ready' : stage.status,
            )
            const duration = formatDuration(stage.durationMs)
            const branchId = `${listId}-${index}`
            return (
              <li
                className='stage'
                key={stage.key}
                data-status={serving ? 'pass' : stage.status}
                data-selected={selected}
                style={{
                  animationDelay: `calc(var(--motion-step) * ${Math.min(index, 6)})`,
                }}
              >
                <div className='stage-row'>
                  <TooltipButton
                    variant='ghost'
                    className='graph-node'
                    aria-pressed={selected}
                    aria-label={[
                      stage.label,
                      stateLabel,
                      ...(serving ? [] : [duration]),
                    ].join(' · ')}
                    title={[
                      stage.label,
                      stage.description,
                      stateLabel,
                      ...stage.tools,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    onClick={() => onSelectStage(stage.key)}
                  >
                    <span className='stage-icon'>
                      <StatusIcon serving={serving} status={stage.status} />
                    </span>
                    <span className='stage-name'>
                      <span className='text-muted-foreground font-mono text-[11px] font-normal'>
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className='truncate'>{stage.label}</span>
                    </span>
                    <span
                      className={serving ? 'stage-ready' : 'stage-duration'}
                    >
                      {serving ? stateLabel : duration}
                    </span>
                    <span className='stage-tools'>
                      {stage.tools.length ? (
                        <Badge
                          variant='secondary'
                          className='min-w-0 font-mono text-[11px]'
                        >
                          <span className='truncate'>{stage.tools[0]}</span>
                        </Badge>
                      ) : (
                        <span className='truncate'>
                          {serving ? status('service') : stateLabel}
                        </span>
                      )}
                      {stage.tools.length > 1 && (
                        <span>+{stage.tools.length - 1}</span>
                      )}
                    </span>
                    <span className='stage-count'>
                      {stage.passedCount}/{stage.totalCount}
                    </span>
                  </TooltipButton>
                  {group.length > 0 && (
                    <Button
                      variant='ghost'
                      size='icon-xs'
                      className='stage-toggle'
                      aria-expanded={showSteps}
                      aria-controls={showSteps ? branchId : undefined}
                      aria-label={`${stage.label} · ${showSteps ? detail('collapseAll') : detail('expandAll')}`}
                      onClick={() =>
                        setExpanded((prev) => ({
                          ...prev,
                          [stage.key]: !showSteps,
                        }))
                      }
                    >
                      <ChevronDown />
                    </Button>
                  )}
                </div>
                {group.length > 0 && showSteps && (
                  <ul className='stage-steps' id={branchId}>
                    {group.map((step) => (
                      <li key={step.id}>
                        <TooltipButton
                          variant='ghost'
                          size='sm'
                          className='w-full justify-start'
                          title={[
                            step.title,
                            step.tool,
                            isLiveService(step)
                              ? status(
                                  step.status === 'pass' ? 'ready' : 'running',
                                )
                              : formatDuration(step.durationMs),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                          onClick={() => onSelectStage(stage.key, step.id)}
                        >
                          <StatusIcon
                            serving={isLiveService(step)}
                            status={step.status}
                            className='size-3.5'
                          />
                          <span className='truncate'>{step.title}</span>
                        </TooltipButton>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ol>
      </ScrollArea>
    </Card>
  )
}
