import { readAgentSession } from '@/entities/workflow/index.server'

// Session transcripts are only served to the local viewer.
function localRequest(request: Request) {
  const url = new URL(request.url)
  const origin = request.headers.get('origin')
  return (
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
    (!origin || origin === url.origin)
  )
}

export async function GET(
  request: Request,
  context: { params: Promise<{ kind: string; sessionId: string }> },
) {
  const headers = { 'Cache-Control': 'no-store' }
  if (!localRequest(request))
    return Response.json({ error: 'forbidden' }, { status: 403, headers })
  const { kind, sessionId } = await context.params
  let decodedKind = kind
  let decodedId = sessionId
  try {
    decodedKind = decodeURIComponent(kind)
    decodedId = decodeURIComponent(sessionId)
  } catch {
    return Response.json({ error: 'invalid_session' }, { status: 400, headers })
  }
  const history = readAgentSession(decodedKind, decodedId)
  if (!history)
    return Response.json({ error: 'invalid_session' }, { status: 400, headers })
  if (!history.found)
    return Response.json(
      { ...history, error: 'session_not_found' },
      { status: 404, headers },
    )
  return Response.json(history, { headers })
}
