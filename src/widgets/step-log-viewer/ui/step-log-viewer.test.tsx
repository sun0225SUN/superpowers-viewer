import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'
import en from '../../../../messages/en.json'
import { StepLogViewer } from './step-log-viewer'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function viewer(
  expanded: boolean,
  paneId: string | null,
  refreshToken = 0,
  kind: 'task' | 'service' = 'task',
  status: 'running' | 'pass' = 'running',
) {
  return (
    <NextIntlClientProvider locale='en' messages={en}>
      <StepLogViewer
        projectKey='test'
        runId='run'
        stageLabel='Execute'
        expanded={expanded}
        highlighted={false}
        refreshToken={refreshToken}
        onToggle={() => {}}
        step={{
          id: 'one',
          stage: 'execute',
          status,
          kind,
          title: 'Build',
          ottyPaneId: paneId,
          ottyTabId: 't_test',
          artifacts: [],
        }}
      />
    </NextIntlClientProvider>
  )
}

it('subscribes only to a visible bound terminal and closes on tab change, collapse and unmount', async () => {
  const sources: FakeSource[] = []
  class FakeSource extends EventTarget {
    close = vi.fn()
    constructor(public url: string) {
      super()
      sources.push(this)
    }
  }
  vi.stubGlobal('EventSource', FakeSource)
  const fetchMock = vi.fn(async (url: string) =>
    url === '/api/otty/focus'
      ? new Response(null, { status: 502 })
      : Response.json({ lines: ['build log'] }),
  )
  vi.stubGlobal('fetch', fetchMock)
  const { rerender, unmount } = render(viewer(true, null))
  await screen.findByText('build log')
  expect(screen.queryByRole('tab', { name: 'Terminal' })).toBeNull()
  rerender(viewer(true, 'p_test'))
  const open = () =>
    fireEvent.click(screen.getByRole('tab', { name: 'Terminal' }))
  expect(sources).toHaveLength(0)
  open()
  expect(sources[0].url).toBe('/api/otty/stream?paneId=p_test')
  act(() => {
    sources[0].dispatchEvent(
      new MessageEvent('status', {
        data: JSON.stringify({ state: 'connected', agentState: 'idle' }),
      }),
    )
    sources[0].dispatchEvent(
      new MessageEvent('frame', {
        data: JSON.stringify({ content: '\x1b[31mexample\x1b[0m' }),
      }),
    )
  })
  expect(screen.getByText('Connected · idle')).toBeTruthy()
  expect(screen.getByText('example').classList.contains('text-red-400')).toBe(
    true,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Focus Otty' }))
  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(fetchMock).toHaveBeenCalledWith(
    '/api/otty/focus',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ paneId: 'p_test', tabId: 't_test' }),
    }),
  )
  fireEvent.click(screen.getByRole('tab', { name: 'Logs' }))
  expect(sources[0].close).toHaveBeenCalledOnce()
  open()
  rerender(viewer(false, 'p_test'))
  expect(sources[1].close).toHaveBeenCalledOnce()
  rerender(viewer(true, 'p_test'))
  expect(sources).toHaveLength(3)
  unmount()
  expect(sources[2].close).toHaveBeenCalledOnce()
})

it('highlights only newly appended live rows, including a replaced trailing blank', async () => {
  let lines = ['start', '']
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ offset: 0, lines })),
  )
  const { rerender } = render(viewer(true, null))
  await screen.findByText('start')
  expect(document.querySelector('.log-addition')).toBeNull()
  lines = ['start', 'next', 'finish', '']
  rerender(viewer(true, null, 1))
  await screen.findByText('finish')
  expect(document.querySelectorAll('.log-addition')).toHaveLength(2)
  expect(screen.getByText('start').closest('.log-addition')).toBeNull()
  fireEvent.change(screen.getByPlaceholderText(en.step.searchLogs), {
    target: { value: 'next' },
  })
  expect(document.querySelector('.log-addition')).toBeNull()
})

it('keeps the live terminal and removes the spinner only for services', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ lines: ['log'] })),
  )
  const { container, rerender } = render(viewer(true, 'p_test'))
  await screen.findByText('log')
  expect(container.querySelector('.animate-spin')).toBeTruthy()
  for (const state of ['running', 'pass'] as const) {
    rerender(viewer(true, 'p_test', 0, 'service', state))
    expect(container.querySelector('.animate-spin')).toBeNull()
    expect(container.querySelector('[data-service]')).toBeTruthy()
    expect(
      screen.getByText(state === 'pass' ? 'Ready' : 'Running'),
    ).toBeTruthy()
    expect(container.textContent).toContain('OttyLive')
    expect(screen.getByRole('tab', { name: 'Terminal' })).toBeTruthy()
  }
})

function sessionViewer(
  paneId: string | null,
  session: { kind: 'codex' | 'grok'; id: string } | null,
) {
  return (
    <NextIntlClientProvider locale='en' messages={en}>
      <StepLogViewer
        projectKey='test'
        runId='run'
        stageLabel='Execute'
        expanded={true}
        highlighted={false}
        refreshToken={0}
        onToggle={() => {}}
        step={{
          id: 'one',
          stage: 'execute',
          status: 'pass',
          title: 'Execute',
          ottyPaneId: paneId,
          agentSession: session,
          artifacts: [],
        }}
      />
    </NextIntlClientProvider>
  )
}

const HISTORY = {
  kind: 'grok',
  id: '01a29ca3-02e1-7c21-9377-6be067d995f3',
  found: true,
  file: '/tmp/updates.jsonl',
  size: 10,
  modifiedAt: null,
  cwd: '/wt',
  title: 'Grok task',
  startedAt: null,
  entries: [
    { role: 'user', timestamp: '2026-12-22T07:24:19.000Z', text: 'hello grok' },
    {
      role: 'tool_call',
      timestamp: '2026-12-22T07:24:20.000Z',
      name: 'read_file',
      text: '{"target_file":"a.ts"}',
    },
    {
      role: 'assistant',
      timestamp: '2026-12-22T07:24:21.000Z',
      text: 'grok reply',
    },
  ],
  totalEntries: 3,
  truncated: false,
}

it('shows persisted session history directly when a step has agentSession but no live pane', async () => {
  const fetchMock = vi.fn(async (url: string) =>
    url.startsWith('/api/sessions/')
      ? Response.json(HISTORY)
      : Response.json({ lines: ['step log'] }),
  )
  vi.stubGlobal('fetch', fetchMock)
  render(sessionViewer(null, { kind: 'grok', id: HISTORY.id }))
  const tab = await screen.findByRole('tab', { name: 'Session history' })
  fireEvent.click(tab)
  expect(await screen.findByText('hello grok')).toBeTruthy()
  expect(screen.getByText('grok reply')).toBeTruthy()
  expect(screen.getByText('Grok')).toBeTruthy()
  expect(screen.getByText('01a29ca3')).toBeTruthy()
  expect(screen.getByText('Tool')).toBeTruthy()
  expect(fetchMock).toHaveBeenCalledWith(
    '/api/sessions/grok/' + HISTORY.id,
    expect.anything(),
  )
})

it('shows a not-found state when the session transcript is missing', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.startsWith('/api/sessions/')
        ? Response.json(
            { ...HISTORY, found: false, entries: [] },
            { status: 404 },
          )
        : Response.json({ lines: [] }),
    ),
  )
  render(sessionViewer(null, { kind: 'grok', id: HISTORY.id }))
  fireEvent.click(await screen.findByRole('tab', { name: 'Session history' }))
  expect(await screen.findByText('Session transcript not found')).toBeTruthy()
})

it('keeps the live terminal by default and falls back to history when the pane is missing', async () => {
  const sources: FakeSourceLike[] = []
  class FakeSource extends EventTarget {
    close = vi.fn()
    constructor(public url: string) {
      super()
      sources.push(this)
    }
  }
  type FakeSourceLike = FakeSource
  vi.stubGlobal('EventSource', FakeSource)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.startsWith('/api/sessions/')
        ? Response.json(HISTORY)
        : Response.json({ lines: [] }),
    ),
  )
  render(sessionViewer('p_test', { kind: 'grok', id: HISTORY.id }))
  fireEvent.click(await screen.findByRole('tab', { name: 'Terminal' }))
  expect(sources).toHaveLength(1)
  expect(screen.queryByTestId('agent-session-pane')).toBeNull()
  // Manual toggle to history and back.
  fireEvent.click(screen.getByRole('button', { name: 'Session history' }))
  expect(await screen.findByText('hello grok')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Live terminal' }))
  expect(sources).toHaveLength(2)
  act(() => {
    sources[1].dispatchEvent(
      new MessageEvent('status', {
        data: JSON.stringify({ state: 'missing', agentState: null }),
      }),
    )
  })
  // User pinned live, so no automatic switch.
  expect(screen.queryByTestId('agent-session-pane')).toBeNull()
})

it('automatically falls back to session history when the live pane disappears', async () => {
  const sources: EventTarget[] = []
  class FakeSource extends EventTarget {
    close = vi.fn()
    constructor(public url: string) {
      super()
      sources.push(this)
    }
  }
  vi.stubGlobal('EventSource', FakeSource)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.startsWith('/api/sessions/')
        ? Response.json(HISTORY)
        : Response.json({ lines: [] }),
    ),
  )
  render(sessionViewer('p_test', { kind: 'grok', id: HISTORY.id }))
  fireEvent.click(await screen.findByRole('tab', { name: 'Terminal' }))
  act(() => {
    sources[0].dispatchEvent(
      new MessageEvent('status', {
        data: JSON.stringify({ state: 'missing', agentState: null }),
      }),
    )
  })
  expect(await screen.findByText('hello grok')).toBeTruthy()
  expect(
    screen.getByText(
      'The Otty pane is closed or missing. Switched to session history.',
    ),
  ).toBeTruthy()
})
