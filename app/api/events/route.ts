import { subscribeWorkspaceChanges } from '@/entities/workflow/index.server'

export async function GET(request: Request) {
  const encoder = new TextEncoder()

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false

      const send = (event: string, data: unknown) => {
        if (closed) return
        try {
          controller.enqueue(
            encoder.encode(
              `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
            ),
          )
        } catch {
          closed = true
        }
      }

      send('connected', { timestamp: new Date().toISOString() })

      const unsubscribe = subscribeWorkspaceChanges((payload) => {
        send('change', payload)
      })

      const heartbeat = setInterval(() => {
        send('heartbeat', { timestamp: new Date().toISOString() })
      }, 20_000)

      const cleanup = () => {
        if (closed) return
        closed = true
        clearInterval(heartbeat)
        unsubscribe()
        try {
          controller.close()
        } catch {
          // ignore
        }
      }

      request.signal.addEventListener('abort', cleanup)
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  })
}
