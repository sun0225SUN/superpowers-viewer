'use client'

import {
  Activity,
  FolderPlus,
  Pause,
  Play,
  RefreshCw,
  Terminal,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import { LanguageToggle } from '@/features/language'
import { ThemeToggle } from '@/features/theme'
import { cn } from '@/shared/lib/cn'
import { Button } from '@/shared/ui/button'

interface TopBarProps {
  workspaceDir: string
  sseStatus: 'live' | 'paused' | 'reconnecting'
  refreshing: boolean
  onToggleLive: () => void
  onRefresh: () => void
  onOpenNewProject: () => void
}

export function TopBar({
  workspaceDir,
  sseStatus,
  refreshing,
  onToggleLive,
  onRefresh,
  onOpenNewProject,
}: TopBarProps) {
  const t = useTranslations('topBar')

  return (
    <header className='border-border bg-background/95 sticky top-0 z-30 flex h-13 shrink-0 items-center justify-between gap-3 border-b px-4 backdrop-blur-xs'>
      <div className='flex min-w-0 items-center gap-3'>
        <div className='flex items-center gap-2'>
          <div className='bg-foreground text-background flex size-7 items-center justify-center rounded-md'>
            <Terminal className='size-4' />
          </div>
          <div className='min-w-0'>
            <div className='flex items-center gap-2'>
              <span className='text-foreground text-sm font-semibold tracking-tight'>
                superpowers-viewer
              </span>
              <span className='border-border bg-muted/60 text-muted-foreground hidden rounded border px-1.5 py-0.5 font-mono text-[10px] sm:inline-block'>
                {t('subtitle')}
              </span>
            </div>
          </div>
        </div>

        {workspaceDir ? (
          <div
            title={`${t('workspaceDir')}: ${workspaceDir}`}
            className='border-border/70 bg-muted/40 text-muted-foreground hidden max-w-xs truncate rounded-md border px-2 py-0.5 font-mono text-[11px] xl:block'
          >
            {workspaceDir}
          </div>
        ) : null}
      </div>

      <div className='flex items-center gap-1.5'>
        <button
          type='button'
          onClick={onToggleLive}
          className={cn(
            'inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors',
            sseStatus === 'live'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-400'
              : sseStatus === 'reconnecting'
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400'
                : 'border-border bg-muted/50 text-muted-foreground hover:bg-muted',
          )}
        >
          <span
            className={cn(
              'size-1.5 rounded-full',
              sseStatus === 'live'
                ? 'animate-pulse bg-emerald-500'
                : sseStatus === 'reconnecting'
                  ? 'bg-amber-500'
                  : 'bg-muted-foreground/50',
            )}
          />
          <span>{t(sseStatus)}</span>
          {sseStatus === 'paused' ? (
            <Play className='size-3' />
          ) : (
            <Pause className='size-3' />
          )}
        </button>

        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={onRefresh}
          disabled={refreshing}
          className='h-8 gap-1.5 px-2.5 text-xs'
        >
          <RefreshCw className={cn('size-3.5', refreshing && 'animate-spin')} />
          <span className='hidden sm:inline'>{t('refresh')}</span>
        </Button>

        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={onOpenNewProject}
          className='h-8 gap-1.5 px-2.5 text-xs'
        >
          <FolderPlus className='size-3.5' />
          <span className='hidden sm:inline'>{t('newProject')}</span>
        </Button>

        <div className='bg-border mx-0.5 hidden h-4 w-px sm:block' />

        <span className='border-border bg-muted/40 text-muted-foreground hidden items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] md:inline-flex'>
          <Activity className='size-3' />
          ⌘K
        </span>

        <LanguageToggle />
        <ThemeToggle />
      </div>
    </header>
  )
}
