'use client'

import { ArrowUpRight, LoaderCircle } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useMemo, useRef, useState } from 'react'
import { parseAnsiLine, stripAnsi } from '@/shared/lib/ansi'
import { cn } from '@/shared/lib/cn'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import { Label } from '@/shared/ui/label'
import { ScrollArea } from '@/shared/ui/scroll-area'
import { Switch } from '@/shared/ui/switch'
import { CopyButton } from './copy-button'

export type OttyPaneState = 'connecting' | 'connected' | 'offline' | 'missing'
type Connection = OttyPaneState
type Notice = 'focusFailed' | 'missing' | null

export function OttyTerminalPane({
  paneId,
  tabId,
  active,
  onStateChange,
}: {
  active: boolean
  paneId: string
  tabId?: string | null
  /** Reports stream state changes (e.g. pane closed) to the parent. */
  onStateChange?: (state: OttyPaneState) => void
}) {
  const t = useTranslations('otty')
  const step = useTranslations('step')
  const [state, setState] = useState<Connection>('connecting')
  const [agent, setAgent] = useState<string | null>(null)
  const [content, setContent] = useState<string | null>(null)
  const [tail, setTail] = useState(true)
  const [focusing, setFocusing] = useState(false)
  const [notice, setNotice] = useState<Notice>(null)
  const viewport = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!active) return
    const stream = new EventSource(
      `/api/otty/stream?paneId=${encodeURIComponent(paneId)}`,
    )
    stream.addEventListener('status', (event) => {
      const { state, agentState } = JSON.parse(event.data)
      setState(state)
      setAgent(agentState)
    })
    stream.addEventListener('frame', (event) =>
      setContent(JSON.parse(event.data).content),
    )
    stream.onerror = () => {
      setState('offline')
      setAgent(null)
    }
    return () => stream.close()
  }, [paneId, active])

  const stateListener = useRef(onStateChange)
  stateListener.current = onStateChange
  useEffect(() => {
    stateListener.current?.(state)
  }, [state])

  useEffect(() => {
    const el = viewport.current
    if (tail && el && content !== null) el.scrollTop = el.scrollHeight
  }, [content, tail])

  async function focus() {
    setFocusing(true)
    setNotice(null)
    try {
      const res = await fetch('/api/otty/focus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paneId, tabId: tabId ?? undefined }),
      })
      if (!res.ok) setNotice(res.status === 404 ? 'missing' : 'focusFailed')
    } catch {
      setNotice('focusFailed')
    } finally {
      setFocusing(false)
    }
  }

  const frame = useMemo(() => {
    let offset = 0
    return parseAnsiLine(content ?? '').map((segment) => {
      const key = offset
      offset += segment.text.length
      return (
        <span
          key={key}
          className={cn(
            segment.fg,
            segment.bg,
            segment.bold && 'font-semibold',
            segment.dim && 'opacity-65',
            segment.italic && 'italic',
            segment.underline && 'underline',
          )}
        >
          {segment.text}
        </span>
      )
    })
  }, [content])

  return (
    <>
      <div className='flex flex-wrap items-center gap-3 px-3 py-2'>
        <Badge variant='outline' role='status'>
          <span
            className={cn(
              'size-1.5 rounded-full',
              state === 'connected'
                ? 'live-indicator bg-emerald-500'
                : state === 'connecting'
                  ? 'bg-muted-foreground'
                  : 'bg-amber-500',
            )}
          />
          {t(state)}
          {agent && ` · ${agent}`}
        </Badge>
        <code className='text-muted-foreground mr-auto truncate text-xs'>
          {paneId}
        </code>
        <Label className='text-xs'>
          <Switch
            size='sm'
            checked={tail}
            onCheckedChange={setTail}
            aria-label={step('liveTail')}
          />
          {step('liveTail')}
        </Label>
        <CopyButton
          label={t('copy')}
          getText={content === null ? null : () => stripAnsi(content)}
        />
        <Button
          className='otty-focus'
          variant='outline'
          size='sm'
          onClick={focus}
          disabled={focusing}
        >
          {focusing ? (
            <LoaderCircle className='animate-spin' />
          ) : (
            <ArrowUpRight />
          )}
          {t('focus')}
        </Button>
      </div>
      {notice && (
        <p role='alert' className='text-destructive px-3 pb-2 text-xs'>
          {t(notice)}
        </p>
      )}
      {state !== 'connected' && content !== null && (
        <p className='text-muted-foreground px-3 pb-2 text-xs'>{t('stale')}</p>
      )}
      <ScrollArea
        horizontal
        viewportRef={viewport}
        viewportClassName='max-h-[60svh] bg-neutral-950 text-neutral-100'
      >
        <pre className='min-h-36 min-w-max p-4 font-mono text-[13px] leading-5'>
          {content === null ? t(state) : frame}
        </pre>
      </ScrollArea>
    </>
  )
}
