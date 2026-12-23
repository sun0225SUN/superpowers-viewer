// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { focusOtty, streamOtty } from './otty.server'

const execFile = vi.hoisted(() => vi.fn())
vi.mock('node:child_process', () => ({ execFile }))

const base = 'http://localhost:3000/api/otty/'
const post = (body: unknown) =>
  focusOtty(
    new Request(`${base}focus`, { method: 'POST', body: JSON.stringify(body) }),
  )
const get = (query: string, signal?: AbortSignal) =>
  streamOtty(new Request(`${base}stream?${query}`, { signal }))

beforeEach(() => {
  execFile.mockReset()
  execFile.mockImplementation((_file, args, _options, done) =>
    done(
      null,
      args[1] === 'show' ? '{"data":{"agent_state":"idle"}}' : 'screen',
      '',
    ),
  )
})
afterEach(() => vi.useRealTimers())

describe('Otty endpoints with mocked CLI', () => {
  it('rejects invalid, missing and ambiguous selectors before executing', async () => {
    for (const query of [
      '',
      'paneId=t_a',
      'paneId=p_',
      'paneId=p_bad%20',
      'paneId=p_a&paneId=p_b',
      'paneId=p_a%3Bx',
    ]) {
      expect(get(query).status).toBe(400)
    }
    for (const body of [
      null,
      {},
      [],
      { paneId: 123 },
      { paneId: 'p_a', tabId: 'x' },
      { tabId: 't_a', paneId: null },
      { tabId: 't_abc\n' },
    ]) {
      expect((await post(body)).status).toBe(400)
    }
    expect(execFile).not.toHaveBeenCalled()
  })
  it('refuses requests from another site', () => {
    expect(
      streamOtty(
        new Request(`${base}stream?paneId=p_test`, {
          headers: { Origin: 'https://example.com' },
        }),
      ).status,
    ).toBe(403)
    expect(execFile).not.toHaveBeenCalled()
  })
  it('focuses a tab before its pane using separate argument arrays', async () => {
    expect((await post({ tabId: 't_test', paneId: 'p_test' })).status).toBe(200)
    expect(execFile.mock.calls.map(([file, args]) => [file, args])).toEqual([
      ['/usr/local/bin/otty', ['tab', 'focus', '--tab', 't_test']],
      ['/usr/local/bin/otty', ['pane', 'focus', '--pane', 'p_test']],
    ])
  })
  it('distinguishes missing targets and an unavailable CLI', async () => {
    execFile.mockImplementationOnce((_file, _args, _options, done) =>
      done({ code: 4 }, '', 'No tab matched selector'),
    )
    expect((await post({ tabId: 't_test' })).status).toBe(404)
    execFile.mockImplementationOnce((_file, _args, _options, done) =>
      done({ code: 'ENOENT' }, '', ''),
    )
    expect((await post({ paneId: 'p_test' })).status).toBe(502)
  })
  it('deduplicates captures and status, keeps the stream alive and stops on abort', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const res = get('paneId=p_test', controller.signal)
    const text = res.text()
    await vi.advanceTimersByTimeAsync(20100)
    expect(execFile.mock.calls[0][1]).toEqual([
      'pane',
      'capture',
      '--pane',
      'p_test',
      '--ansi',
      '--trim',
      '--lines',
      '120',
    ])
    expect(execFile.mock.calls.length).toBeGreaterThan(4)
    controller.abort()
    const calls = execFile.mock.calls.length
    await vi.advanceTimersByTimeAsync(5000)
    expect(execFile).toHaveBeenCalledTimes(calls)
    const events = await text
    expect(events.match(/^event: .+$/gm)).toEqual([
      'event: status',
      'event: frame',
      'event: heartbeat',
    ])
    expect(events).toContain('"agentState":"idle"')
  })
  it('recovers from a missing pane, pushes changed output, and cancels a pending capture', async () => {
    vi.useFakeTimers()
    execFile.mockImplementationOnce((_file, _args, _options, done) =>
      done({ code: 4 }, '', ''),
    )
    const reader = get('paneId=p_test').body?.getReader()
    const read = async () =>
      new TextDecoder().decode((await reader?.read())?.value)
    expect(await read()).toContain('missing')
    await vi.advanceTimersByTimeAsync(1100)
    expect(await read()).toContain('connected')
    expect(await read()).toContain('screen')
    execFile.mockImplementationOnce((_file, _args, _options, done) =>
      done(null, 'updated', ''),
    )
    await vi.advanceTimersByTimeAsync(1000)
    expect(await read()).toContain('updated')
    execFile.mockImplementationOnce(() => undefined)
    await vi.advanceTimersByTimeAsync(1000)
    const signal = execFile.mock.calls.at(-1)?.[2].signal
    await reader?.cancel()
    expect(signal.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })
})
