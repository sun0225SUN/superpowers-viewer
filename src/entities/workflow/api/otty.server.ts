import { execFile } from 'node:child_process'
import { isPaneId, isTabId } from '../lib/parsers'

function runOtty(args: string[], signal: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    execFile(
      '/usr/local/bin/otty',
      args,
      { signal, timeout: 3500, maxBuffer: 2 * 1024 * 1024, encoding: 'utf8' },
      (error, stdout, stderr) => {
        if (error) {
          reject(
            new Error(
              error.code === 4 || /no (pane|tab) matched/i.test(stderr)
                ? 'missing'
                : 'offline',
            ),
          )
          return
        }
        resolve(stdout)
      },
    )
  })
}

function failure(error: unknown) {
  return error instanceof Error && error.message === 'missing'
    ? 'missing'
    : 'offline'
}

// Terminal output and focus are only for the local viewer.
function localRequest(request: Request) {
  const url = new URL(request.url)
  const origin = request.headers.get('origin')
  return (
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
    (!origin || origin === url.origin)
  )
}

export async function focusOtty(request: Request) {
  if (!localRequest(request))
    return Response.json({ error: 'forbidden' }, { status: 403 })
  const body = await request.json().catch(() => null)
  const invalid = () =>
    Response.json({ error: 'invalid_target' }, { status: 400 })
  if (!body || typeof body !== 'object' || Array.isArray(body)) return invalid()
  const { paneId, tabId } = body
  if (
    (paneId === undefined && tabId === undefined) ||
    (paneId !== undefined && !isPaneId(paneId)) ||
    (tabId !== undefined && !isTabId(tabId))
  )
    return invalid()
  try {
    if (tabId) await runOtty(['tab', 'focus', '--tab', tabId], request.signal)
    if (paneId)
      await runOtty(['pane', 'focus', '--pane', paneId], request.signal)
    return Response.json({ ok: true })
  } catch (error) {
    const reason = failure(error)
    return Response.json(
      { error: reason },
      { status: reason === 'missing' ? 404 : 502 },
    )
  }
}

async function readState(paneId: string, signal: AbortSignal) {
  try {
    const output = await runOtty(
      ['pane', 'show', '--pane', paneId, '--json'],
      signal,
    )
    const state = JSON.parse(output)?.data?.agent_state
    return typeof state === 'string' ? state : null
  } catch {
    // Captures still work on versions without agent metadata.
    return null
  }
}

export function streamOtty(request: Request) {
  if (!localRequest(request))
    return Response.json({ error: 'forbidden' }, { status: 403 })
  const ids = new URL(request.url).searchParams.getAll('paneId')
  const paneId = ids[0]
  if (ids.length !== 1 || !isPaneId(paneId))
    return Response.json({ error: 'invalid_pane' }, { status: 400 })

  const encoder = new TextEncoder()
  const abort = new AbortController()
  let poll: ReturnType<typeof setTimeout> | undefined
  let heartbeat: ReturnType<typeof setInterval> | undefined
  function stop() {
    request.signal.removeEventListener('abort', onAbort)
    clearTimeout(poll)
    clearInterval(heartbeat)
    abort.abort()
  }
  let controller: ReadableStreamDefaultController<Uint8Array>
  function onAbort() {
    stop()
    controller.close()
  }
  const stream = new ReadableStream<Uint8Array>({
    start(target) {
      controller = target
      if (request.signal.aborted) {
        onAbort()
        return
      }
      request.signal.addEventListener('abort', onAbort, { once: true })
      let lastStatus = ''
      let lastFrame: string | undefined
      function send(event: string, data: unknown) {
        if (!abort.signal.aborted)
          target.enqueue(
            encoder.encode(
              `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
            ),
          )
      }
      function status(state: string, agentState: string | null = null) {
        const next = { state, agentState }
        const key = JSON.stringify(next)
        if (key === lastStatus) return
        lastStatus = key
        send('status', next)
      }
      async function capture() {
        try {
          const content = await runOtty(
            [
              'pane',
              'capture',
              '--pane',
              paneId,
              '--ansi',
              '--trim',
              '--lines',
              '120',
            ],
            abort.signal,
          )
          if (abort.signal.aborted) return
          const agentState = await readState(paneId, abort.signal)
          status('connected', agentState)
          if (content !== lastFrame) {
            lastFrame = content
            send('frame', { content })
          }
        } catch (error) {
          status(failure(error))
        } finally {
          if (!abort.signal.aborted) poll = setTimeout(capture, 1000)
        }
      }
      heartbeat = setInterval(
        () => send('heartbeat', { timestamp: Date.now() }),
        20000,
      )
      void capture()
    },
    cancel: stop,
  })
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  })
}
