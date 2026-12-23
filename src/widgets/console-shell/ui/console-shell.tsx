'use client'

import {
  Files,
  FolderGit2,
  HardDrive,
  History,
  Layers3,
  PanelLeft,
  PanelsTopLeft,
  Settings,
  Terminal,
  Workflow,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type ReactNode, useCallback, useEffect, useState } from 'react'
import { cn } from '@/shared/lib/cn'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/shared/ui/breadcrumb'
import { Button } from '@/shared/ui/button'
import { ScrollArea } from '@/shared/ui/scroll-area'
import { Sheet, SheetContent, SheetTitle } from '@/shared/ui/sheet'
import {
  Tooltip,
  TooltipButton,
  TooltipContent,
  TooltipTrigger,
} from '@/shared/ui/tooltip'

import './console-shell.css'

const links = {
  overview: PanelsTopLeft,
  actions: Workflow,
  projects: FolderGit2,
  artifacts: Files,
  cli: Terminal,
  settings: Settings,
}
export type ModuleKey = keyof typeof links
export function ConsoleShell({
  page,
  navigate,
  history,
  children,
  toolbar,
  workspaceDir,
}: {
  page: ModuleKey
  navigate: (page: ModuleKey) => void
  history: ReactNode
  children: ReactNode
  toolbar: ReactNode
  workspaceDir: string
}) {
  const t = useTranslations('console')
  const [compact, setCompact] = useState(false)
  const [mobile, setMobile] = useState(false)
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const media = window.matchMedia?.('(width < 48rem)')
    if (!media) return
    const syncLayout = () => {
      setNarrow(media.matches)
      if (!media.matches) setMobile(false)
    }
    syncLayout()
    media.addEventListener('change', syncLayout)
    return () => media.removeEventListener('change', syncLayout)
  }, [])
  const toggle = useCallback(() => {
    if (narrow) setMobile((v) => !v)
    else setCompact((v) => !v)
  }, [narrow])
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'b') {
        e.preventDefault()
        toggle()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [toggle])
  function sidebar(small: boolean) {
    return (
      <div className='flex h-full flex-col'>
        <div className='flex h-14 shrink-0 items-center gap-2.5 border-b px-4'>
          <span className='bg-foreground text-background grid size-7 shrink-0 place-items-center rounded-lg'>
            <Layers3 size={18} />
          </span>
          <strong className='sidebar-label text-base font-semibold tracking-tight'>
            Superpowers{' '}
            <span className='text-muted-foreground font-normal'>Viewer</span>
          </strong>
        </div>
        <ScrollArea className='min-h-0 flex-1'>
          <nav className='flex flex-col gap-1 p-3 [@media(max-height:700px)]:gap-0'>
            {(Object.keys(links) as ModuleKey[]).map((key) => {
              const Icon = links[key]
              return (
                <TooltipButton
                  variant='ghost'
                  size='default'
                  type='button'
                  key={key}
                  title={t(key)}
                  aria-label={t(key)}
                  aria-current={page === key ? 'page' : undefined}
                  onClick={() => {
                    navigate(key)
                    setMobile(false)
                  }}
                  className={cn(
                    'hover:bg-muted flex h-9 w-full items-center justify-start gap-3 rounded-md px-2.5 text-sm transition-colors [@media(max-height:700px)]:h-8',
                    page === key
                      ? 'bg-muted text-foreground font-medium'
                      : 'text-muted-foreground',
                  )}
                >
                  <Icon size={16} />
                  <span className='sidebar-label'>{t(key)}</span>
                </TooltipButton>
              )
            })}
          </nav>
          <div className='relative overflow-hidden'>
            {small && (
              <TooltipButton
                variant='ghost'
                size='icon'
                type='button'
                aria-label={t('history')}
                title={t('history')}
                onClick={toggle}
                className='sidebar-shortcut hover:bg-muted mx-3 rounded-md p-2.5'
              >
                <History size={16} />
              </TooltipButton>
            )}
            <div
              inert={small}
              aria-hidden={small}
              className='sidebar-history border-t'
              onClickCapture={(e) => {
                if ((e.target as Element).closest('[data-run]'))
                  setMobile(false)
              }}
            >
              {history}
            </div>
          </div>
        </ScrollArea>
        <div
          className='text-muted-foreground hidden items-center gap-2.5 border-t p-5 text-xs [@media(min-height:800px)]:flex'
          title={workspaceDir}
        >
          <HardDrive size={16} className='shrink-0' />
          <span className='sidebar-label truncate'>
            {t('workspace')} · workspace/
          </span>
        </div>
      </div>
    )
  }
  return (
    <div className='flex h-svh'>
      <aside
        data-compact={compact}
        className={cn(
          'console-sidebar bg-sidebar hidden shrink-0 border-r md:block',
          compact ? 'w-16' : 'w-68',
        )}
      >
        {!narrow && sidebar(compact)}
      </aside>
      <Sheet open={mobile} onOpenChange={setMobile}>
        <SheetContent side='left' className='max-w-80'>
          <SheetTitle className='sr-only'>{t('workspace')}</SheetTitle>
          {sidebar(false)}
        </SheetContent>
      </Sheet>
      <div className='flex min-w-0 flex-1 flex-col'>
        <header className='flex h-14 shrink-0 items-center gap-2 border-b px-2 md:px-5'>
          <Tooltip>
            <TooltipTrigger
              render={<Button variant='ghost' size='icon' />}
              aria-expanded={narrow ? mobile : !compact}
              aria-label={t('toggle')}
              onClick={toggle}
              className='hover:bg-muted rounded-md p-2'
            >
              <PanelLeft size={16} />
            </TooltipTrigger>
            <TooltipContent>{t('toggle')} (⌘B)</TooltipContent>
          </Tooltip>
          <Breadcrumb className='mr-auto min-w-0'>
            <BreadcrumbList className='flex-nowrap'>
              <BreadcrumbItem className='hidden lg:flex'>
                {t('workspace')}
              </BreadcrumbItem>
              <BreadcrumbSeparator className='hidden lg:flex' />
              <BreadcrumbItem className='min-w-0'>
                <BreadcrumbPage className='truncate'>{t(page)}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          {toolbar}
        </header>
        <main key={page} className='min-h-0 flex-1'>
          <ScrollArea className='h-full'>{children}</ScrollArea>
        </main>
      </div>
    </div>
  )
}
