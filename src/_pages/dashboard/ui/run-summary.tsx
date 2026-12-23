import {
  Clock,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  User,
} from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { StatusBadge, type WorkflowRun } from '@/entities/workflow'
import { formatDuration, formatRelativeTime } from '@/shared/lib/format'
import { Badge } from '@/shared/ui/badge'
import { Card, CardFooter, CardHeader } from '@/shared/ui/card'
export function RunSummary({ activeRun }: { activeRun: WorkflowRun }) {
  const locale = useLocale()
  const tSource = useTranslations('source')
  const tStatus = useTranslations('status')
  return (
    <Card className='shadow-xs'>
      <CardHeader className='gap-4'>
        <div className='text-muted-foreground flex flex-wrap items-center gap-2 text-xs'>
          <FolderGit2 size={15} />
          {activeRun.projectName}
          <Badge variant='outline' className='bg-muted rounded px-1.5 py-0.5'>
            {tSource(activeRun.source)}
          </Badge>
          <span className='mr-auto font-mono break-all'>{activeRun.id}</span>
          <span className='inline-flex items-center gap-1.5'>
            <Clock size={14} />
            {formatDuration(activeRun.durationMs)} ·{' '}
            {formatRelativeTime(activeRun.updatedAt, locale)}
          </span>
        </div>
        <div className='flex flex-wrap items-center gap-3'>
          <h1 className='text-xl font-semibold tracking-tight wrap-anywhere sm:text-2xl'>
            {activeRun.title}
          </h1>
          <StatusBadge
            status={activeRun.status}
            serving={activeRun.serving}
            label={tStatus(activeRun.status)}
          />
        </div>
        <div className='text-muted-foreground flex flex-wrap items-center gap-2 text-xs wrap-anywhere'>
          {activeRun.branch ? (
            <Badge
              variant='outline'
              className='border-border bg-muted/40 inline-flex max-w-full items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] whitespace-normal'
            >
              <GitBranch className='size-3' />
              {activeRun.branch}
            </Badge>
          ) : null}
          {activeRun.commitRange ? (
            <Badge
              variant='outline'
              className='border-border bg-muted/40 inline-flex max-w-full items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] whitespace-normal'
            >
              <GitCommitHorizontal className='size-3' />
              {activeRun.commitRange}
            </Badge>
          ) : null}
          {activeRun.actor ? (
            <Badge
              variant='outline'
              className='border-border bg-muted/40 inline-flex max-w-full items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] whitespace-normal'
            >
              <User className='size-3' />
              {activeRun.actor}
            </Badge>
          ) : null}
          {activeRun.worktree ? (
            <Badge
              variant='outline'
              className='border-border bg-muted/40 max-w-full rounded-md border px-2 py-0.5 font-mono text-[11px] whitespace-normal'
            >
              {activeRun.worktree}
            </Badge>
          ) : null}
          {activeRun.tags.map((tag) => (
            <Badge
              variant='outline'
              key={tag}
              className='border-border/80 bg-background rounded-full border px-2 py-0.5 font-mono text-[10px]'
            >
              #{tag}
            </Badge>
          ))}
        </div>
      </CardHeader>
      {activeRun.summary ? (
        <CardFooter className='text-muted-foreground wrap-anywhere'>
          {activeRun.summary}
        </CardFooter>
      ) : null}
    </Card>
  )
}
