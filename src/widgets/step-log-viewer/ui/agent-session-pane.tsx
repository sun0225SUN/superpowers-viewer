'use client'

import { Bot, History, RefreshCw, SearchX, User, Wrench } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import type {
  AgentSessionEntry,
  AgentSessionHistory,
  AgentSessionRef,
} from '@/entities/workflow'
import { cn } from '@/shared/lib/cn'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/shared/ui/collapsible'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/shared/ui/empty'
import { ScrollArea } from '@/shared/ui/scroll-area'
import { Skeleton } from '@/shared/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui/tooltip'
import { CopyButton } from './copy-button'

const KIND_LABEL: Record<AgentSessionRef['kind'], string> = {
  codex: 'Codex',
  grok: 'Grok',
}

const ROLE_KEY = {
  user: 'roleUser',
  assistant: 'roleAssistant',
  tool_call: 'roleTool',
  tool_result: 'roleResult',
} as const

const ROLE_STYLE: Record<AgentSessionEntry['role'], string> = {
  user: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  assistant: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  tool_call: 'bg-violet-500/10 text-violet-700 dark:text-violet-400',
  tool_result: 'bg-muted text-muted-foreground',
}

const COLLAPSE_CHARS = 600
const COLLAPSE_LINES = 12

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; data: AgentSessionHistory }
  | { status: 'notFound' }
  | { status: 'error' }

function formatTime(value: string | null, locale: string) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleString(locale, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
}

function isLong(text: string) {
  return (
    text.length > COLLAPSE_CHARS || text.split('\n').length > COLLAPSE_LINES
  )
}

function EntryText({
  entry,
  showMore,
  showLess,
}: {
  entry: AgentSessionEntry
  showMore: string
  showLess: string
}) {
  const mono = entry.role === 'tool_call' || entry.role === 'tool_result'
  const pre = cn(
    'font-mono text-xs leading-5 break-words whitespace-pre-wrap',
    mono ? 'text-foreground/85' : 'text-foreground',
  )
  if (!mono || !isLong(entry.text)) {
    return <pre className={pre}>{entry.text}</pre>
  }
  const lines = entry.text.split('\n')
  const preview =
    lines.length > COLLAPSE_LINES
      ? lines.slice(0, 6).join('\n')
      : entry.text.slice(0, 320)
  return (
    <Collapsible className='group/entry'>
      <pre className={cn(pre, 'group-data-open/entry:hidden')}>
        {preview}
        {'\n…'}
      </pre>
      <CollapsibleContent>
        <pre className={pre}>{entry.text}</pre>
      </CollapsibleContent>
      <CollapsibleTrigger className='text-muted-foreground hover:text-foreground mt-1 inline-flex items-center gap-1 text-xs underline-offset-2 hover:underline'>
        <span className='group-data-open/entry:hidden'>{showMore}</span>
        <span className='hidden group-data-open/entry:inline'>{showLess}</span>
      </CollapsibleTrigger>
    </Collapsible>
  )
}

export function AgentSessionPane({
  session,
  active,
  notice,
}: {
  session: AgentSessionRef
  active: boolean
  /** Optional explanation, e.g. why the live terminal fell back to history. */
  notice?: string | null
}) {
  const t = useTranslations('session')
  const locale = useLocale()
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [reload, setReload] = useState(0)
  const { kind, id } = session

  useEffect(() => {
    void reload
    if (!active) return
    let alive = true
    setState({ status: 'loading' })
    fetch(
      '/api/sessions/' +
        encodeURIComponent(kind) +
        '/' +
        encodeURIComponent(id),
      { cache: 'no-store' },
    )
      .then(async (res) => {
        if (!alive) return
        if (res.status === 404) {
          setState({ status: 'notFound' })
          return
        }
        if (!res.ok) {
          setState({ status: 'error' })
          return
        }
        const data = (await res.json()) as AgentSessionHistory
        if (!alive) return
        setState(
          data.found ? { status: 'ready', data } : { status: 'notFound' },
        )
      })
      .catch(() => {
        if (alive) setState({ status: 'error' })
      })
    return () => {
      alive = false
    }
  }, [kind, id, active, reload])

  const data = state.status === 'ready' ? state.data : null

  return (
    <div data-testid='agent-session-pane'>
      <div className='flex flex-wrap items-center gap-2 px-3 py-2'>
        <Badge variant='secondary'>
          <History />
          {t('history')}
        </Badge>
        <Badge variant='outline'>{KIND_LABEL[kind] ?? kind}</Badge>
        <Tooltip>
          <TooltipTrigger
            render={
              <code
                className='text-muted-foreground cursor-default font-mono text-xs'
                title={id}
              />
            }
          >
            {id.slice(0, 8)}
          </TooltipTrigger>
          <TooltipContent className='font-mono'>{id}</TooltipContent>
        </Tooltip>
        <CopyButton label={t('copyId')} getText={() => id} />
        {data?.title && (
          <span className='text-muted-foreground min-w-0 truncate text-xs'>
            {data.title}
          </span>
        )}
        <span className='text-muted-foreground ml-auto text-xs'>
          {data && t('entries', { count: data.entries.length })}
        </span>
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label={t('refresh')}
          onClick={() => setReload((n) => n + 1)}
        >
          <RefreshCw
            className={cn(state.status === 'loading' && 'animate-spin')}
          />
        </Button>
      </div>
      {notice && (
        <p role='status' className='text-muted-foreground px-3 pb-2 text-xs'>
          {notice}
        </p>
      )}
      {data?.truncated && (
        <p className='text-muted-foreground px-3 pb-2 text-xs'>
          {t('truncated', {
            shown: data.entries.length,
            total: data.totalEntries,
          })}
        </p>
      )}
      {state.status === 'loading' && (
        <div
          role='status'
          aria-label={t('loading')}
          className='space-y-3 px-4 py-4'
        >
          <Skeleton className='h-4 w-1/3' />
          <Skeleton className='h-4 w-5/6' />
          <Skeleton className='h-4 w-2/3' />
        </div>
      )}
      {(state.status === 'notFound' ||
        state.status === 'error' ||
        (data !== null && data.entries.length === 0)) && (
        <Empty className='min-h-36 py-8'>
          <EmptyHeader>
            <EmptyMedia variant='icon'>
              <SearchX />
            </EmptyMedia>
            <EmptyTitle>
              {state.status === 'notFound'
                ? t('notFound')
                : state.status === 'error'
                  ? t('loadFailed')
                  : t('empty')}
            </EmptyTitle>
            <EmptyDescription>
              {state.status === 'notFound'
                ? t('notFoundHint', { kind: KIND_LABEL[kind] ?? kind })
                : state.status === 'error'
                  ? t('loadFailedHint')
                  : t('emptyHint')}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {data && data.entries.length > 0 && (
        <ScrollArea viewportClassName='max-h-[60svh]'>
          <ol className='divide-border/60 divide-y'>
            {data.entries.map((entry, index) => {
              const time = formatTime(entry.timestamp, locale)
              const Icon =
                entry.role === 'user'
                  ? User
                  : entry.role === 'assistant'
                    ? Bot
                    : Wrench
              return (
                <li
                  // biome-ignore lint/suspicious/noArrayIndexKey: transcript order is stable
                  key={index}
                  className='grid grid-cols-[auto_1fr] gap-x-3 px-4 py-2.5'
                >
                  <div className='flex w-20 flex-col items-start gap-1'>
                    <Badge
                      variant='outline'
                      className={cn(
                        'rounded border-transparent px-1.5 font-mono text-[10px]',
                        ROLE_STYLE[entry.role],
                      )}
                    >
                      <Icon />
                      {t(ROLE_KEY[entry.role] ?? 'roleAssistant')}
                    </Badge>
                  </div>
                  <div className='min-w-0'>
                    <div className='text-muted-foreground mb-1 flex flex-wrap items-center gap-2 font-mono text-[10px]'>
                      {entry.name && (
                        <span className='text-foreground/70'>{entry.name}</span>
                      )}
                      {entry.status && <span>{entry.status}</span>}
                      {time && (
                        <time dateTime={entry.timestamp ?? undefined}>
                          {time}
                        </time>
                      )}
                    </div>
                    <EntryText
                      entry={entry}
                      showMore={t('showMore')}
                      showLess={t('showLess')}
                    />
                  </div>
                </li>
              )
            })}
          </ol>
        </ScrollArea>
      )}
    </div>
  )
}
