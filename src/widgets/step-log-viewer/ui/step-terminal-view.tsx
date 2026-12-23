'use client'

import { History, SquareTerminal } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'
import type { AgentSessionRef } from '@/entities/workflow'
import { Button } from '@/shared/ui/button'
import { AgentSessionPane } from './agent-session-pane'
import { type OttyPaneState, OttyTerminalPane } from './otty-terminal-pane'

/**
 * Terminal tab body: live Otty stream when the pane exists, persisted agent
 * session history otherwise (terminals close, session transcripts stay).
 */
export function StepTerminalView({
  paneId,
  tabId,
  session,
  active,
}: {
  paneId?: string | null
  tabId?: string | null
  session?: AgentSessionRef | null
  active: boolean
}) {
  const t = useTranslations('session')
  const [mode, setMode] = useState<'live' | 'history'>(
    paneId ? 'live' : 'history',
  )
  const [unavailable, setUnavailable] = useState<OttyPaneState | null>(null)
  const [autoFallback, setAutoFallback] = useState(false)
  // Once the user explicitly picks the live terminal, don't auto-switch away.
  const pinnedLive = useRef(false)

  // Reset when the bound pane or session changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on identity change
  useEffect(() => {
    setMode(paneId ? 'live' : 'history')
    setUnavailable(null)
    setAutoFallback(false)
    pinnedLive.current = false
  }, [paneId, session?.kind, session?.id])

  const canToggle = Boolean(paneId && session)
  const showHistory = Boolean(session) && (mode === 'history' || !paneId)

  function onStateChange(state: OttyPaneState) {
    if (state === 'missing' || state === 'offline') {
      setUnavailable(state)
      if (session && mode === 'live' && !pinnedLive.current) {
        setMode('history')
        setAutoFallback(true)
      }
    } else if (state === 'connected') {
      setUnavailable(null)
    }
  }

  return (
    <div>
      {canToggle && (
        <div className='flex flex-wrap items-center gap-1 px-3 pt-2'>
          <fieldset
            aria-label={t('viewSwitch')}
            className='bg-muted inline-flex rounded-md p-0.5'
          >
            <Button
              size='xs'
              variant={mode === 'live' ? 'outline' : 'ghost'}
              aria-pressed={mode === 'live'}
              onClick={() => {
                pinnedLive.current = true
                setMode('live')
                setAutoFallback(false)
              }}
            >
              <SquareTerminal />
              {t('liveTerminal')}
            </Button>
            <Button
              size='xs'
              variant={mode === 'history' ? 'outline' : 'ghost'}
              aria-pressed={mode === 'history'}
              onClick={() => setMode('history')}
            >
              <History />
              {t('history')}
            </Button>
          </fieldset>
        </div>
      )}
      {showHistory && session ? (
        <AgentSessionPane
          session={session}
          active={active}
          notice={
            autoFallback && unavailable
              ? t(
                  unavailable === 'missing'
                    ? 'fallbackMissing'
                    : 'fallbackOffline',
                )
              : null
          }
        />
      ) : paneId ? (
        <OttyTerminalPane
          active={active}
          paneId={paneId}
          tabId={tabId}
          onStateChange={session ? onStateChange : undefined}
        />
      ) : null}
    </div>
  )
}
