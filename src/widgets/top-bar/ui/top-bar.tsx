'use client'

import { Activity, FolderPlus, Pause, Play, RefreshCw } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { LanguageToggle } from '@/features/language'
import { ThemeToggle } from '@/features/theme'
import { cn } from '@/shared/lib/cn'
import { Button } from '@/shared/ui/button'
import { Separator } from '@/shared/ui/separator'

interface TopBarProps {
  sseStatus: 'live' | 'paused' | 'reconnecting'
  refreshing: boolean
  onToggleLive: () => void
  onRefresh: () => void
  onOpenNewProject: () => void
}

export function TopBar({
  sseStatus,
  refreshing,
  onToggleLive,
  onRefresh,
  onOpenNewProject,
}: TopBarProps) {
  const t = useTranslations('topBar')

  return (
    <div className='flex items-center gap-1.5'>
      <Button
        variant='outline'
        size='sm'
        type='button'
        aria-label={t(sseStatus)}
        onClick={onToggleLive}
        className={cn(
          'inline-flex h-8 items-center gap-1.5 rounded-full border px-2 text-xs font-medium transition-colors',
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
              ? 'live-indicator bg-emerald-500'
              : sseStatus === 'reconnecting'
                ? 'bg-amber-500'
                : 'bg-muted-foreground/50',
          )}
        />
        <span className='hidden sm:inline'>{t(sseStatus)}</span>
        {sseStatus === 'paused' ? (
          <Play className='size-3' />
        ) : (
          <Pause className='size-3' />
        )}
      </Button>

      <Button
        type='button'
        variant='outline'
        size='sm'
        aria-label={t('refresh')}
        onClick={onRefresh}
        disabled={refreshing}
        className='h-8 gap-1.5 px-2.5 text-xs'
      >
        <RefreshCw className={cn('size-3.5', refreshing && 'animate-spin')} />
        <span className='hidden sm:inline'>{t('refresh')}</span>
      </Button>

      <Button
        type='button'
        aria-label={t('newProject')}
        size='sm'
        onClick={onOpenNewProject}
        className='h-8 gap-1.5 px-2.5 text-xs'
      >
        <FolderPlus className='size-3.5' />
        <span className='hidden sm:inline'>{t('newProject')}</span>
      </Button>

      <Separator
        orientation='vertical'
        className='mx-0.5 hidden h-4! sm:block'
      />

      <Button
        variant='outline'
        size='sm'
        type='button'
        onClick={() =>
          window.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'k', metaKey: true }),
          )
        }
        className='border-border bg-muted/40 text-muted-foreground hidden items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] md:inline-flex'
      >
        <Activity className='size-3' />
        ⌘K
      </Button>

      <LanguageToggle />
      <ThemeToggle />
    </div>
  )
}
