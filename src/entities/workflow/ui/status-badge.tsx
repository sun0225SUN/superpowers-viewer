'use client'

import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Circle,
  Clock,
  Loader2,
  MinusCircle,
  XCircle,
} from 'lucide-react'
import { cn } from '@/shared/lib/cn'
import type { RunStatus, StepStatus } from '../model/types'

type AnyStatus = RunStatus | StepStatus

export function StatusIcon({
  status,
  className,
}: {
  status: AnyStatus
  className?: string
}) {
  switch (status) {
    case 'pass':
      return (
        <CheckCircle2
          className={cn('size-4 shrink-0 text-emerald-500', className)}
        />
      )
    case 'fail':
      return (
        <XCircle className={cn('size-4 shrink-0 text-red-500', className)} />
      )
    case 'running':
      return (
        <Loader2
          className={cn('size-4 shrink-0 animate-spin text-sky-500', className)}
        />
      )
    case 'blocked':
      return (
        <AlertTriangle
          className={cn('size-4 shrink-0 text-amber-500', className)}
        />
      )
    case 'queued':
      return (
        <Clock
          className={cn('text-muted-foreground size-4 shrink-0', className)}
        />
      )
    case 'canceled':
      return (
        <Ban
          className={cn('text-muted-foreground size-4 shrink-0', className)}
        />
      )
    case 'skipped':
      return (
        <MinusCircle
          className={cn('text-muted-foreground size-4 shrink-0', className)}
        />
      )
    default:
      return (
        <Circle
          className={cn('text-muted-foreground/70 size-4 shrink-0', className)}
        />
      )
  }
}

const BADGE_STYLES: Record<AnyStatus, string> = {
  pass: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  fail: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400',
  running: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400',
  blocked:
    'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  queued: 'border-border bg-muted/60 text-muted-foreground',
  pending: 'border-border bg-muted/60 text-muted-foreground',
  skipped: 'border-border bg-muted/40 text-muted-foreground',
  canceled: 'border-border bg-muted/60 text-muted-foreground',
}

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: AnyStatus
  label: string
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium',
        BADGE_STYLES[status],
        className,
      )}
    >
      <StatusIcon status={status} className='size-3.5' />
      <span>{label}</span>
    </span>
  )
}
