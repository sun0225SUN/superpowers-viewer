'use client'

import { ChevronRight } from 'lucide-react'
import { type PipelineStageNode, StatusIcon } from '@/entities/workflow'
import { cn } from '@/shared/lib/cn'
import { formatDuration } from '@/shared/lib/format'

interface PipelineGraphProps {
  stages: PipelineStageNode[]
  activeStageKey: string | null
  onSelectStage: (stageKey: string) => void
}

const NODE_RING_STYLES: Record<PipelineStageNode['status'], string> = {
  pass: 'border-emerald-500/35 hover:border-emerald-500/60',
  fail: 'border-red-500/45 bg-red-500/5 hover:border-red-500/70',
  running: 'border-sky-500/45 bg-sky-500/5 hover:border-sky-500/70',
  blocked: 'border-amber-500/45 bg-amber-500/5 hover:border-amber-500/70',
  pending: 'border-border hover:border-foreground/30',
  skipped: 'border-border/70 opacity-75 hover:opacity-100',
}

export function PipelineGraph({
  stages,
  activeStageKey,
  onSelectStage,
}: PipelineGraphProps) {
  if (stages.length === 0) return null

  return (
    <div className='overflow-x-auto pb-1'>
      <div className='flex min-w-max items-center gap-1.5'>
        {stages.map((stage, idx) => {
          const isActive = activeStageKey === stage.key
          return (
            <div key={stage.key} className='flex items-center gap-1.5'>
              <button
                type='button'
                onClick={() => onSelectStage(stage.key)}
                title={stage.description ?? stage.label}
                className={cn(
                  'group bg-card flex min-w-36 flex-col gap-1 rounded-lg border px-3 py-2 text-left transition-all',
                  NODE_RING_STYLES[stage.status],
                  isActive && 'ring-primary/40 ring-2',
                )}
              >
                <div className='flex items-center justify-between gap-2'>
                  <div className='flex min-w-0 items-center gap-1.5'>
                    <StatusIcon status={stage.status} className='size-3.5' />
                    <span className='text-foreground truncate text-xs font-medium'>
                      {stage.label}
                    </span>
                  </div>
                  <span className='text-muted-foreground shrink-0 font-mono text-[10px]'>
                    {stage.passedCount}/{stage.totalCount}
                  </span>
                </div>

                <div className='text-muted-foreground flex items-center justify-between gap-2 text-[11px]'>
                  <span className='truncate font-mono text-[10px]'>
                    {stage.tools.length > 0
                      ? stage.tools.join(', ')
                      : stage.key}
                  </span>
                  <span className='shrink-0 font-mono text-[10px]'>
                    {formatDuration(stage.durationMs)}
                  </span>
                </div>
              </button>

              {idx < stages.length - 1 ? (
                <ChevronRight className='text-muted-foreground/50 size-4 shrink-0' />
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}
