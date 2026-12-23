import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readAgentSession } from './agent-session.server'

const CODEX_ID = '01a29c8d-4976-76f1-b8dc-c9b17c572d6c'
const CODEX_ARCHIVED_ID = '01a29c8d-0000-7000-8000-00000000aaaa'
const GROK_ID = '01a29ca3-02e1-7c21-9377-6be067d995f3'
const GROK_CHAT_ID = '01a29ca3-1111-7000-8000-00000000bbbb'

function jsonl(rows: unknown[]) {
  return rows.map((r) => JSON.stringify(r)).join('\n') + '\n'
}

describe('agent-session.server', () => {
  let tmp: string
  let codexHome: string
  let grokHome: string
  const prev = {
    codex: process.env.SP_CODEX_HOME,
    grok: process.env.SP_GROK_HOME,
  }

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-agent-session-'))
    codexHome = path.join(tmp, 'codex')
    grokHome = path.join(tmp, 'grok')
    process.env.SP_CODEX_HOME = codexHome
    process.env.SP_GROK_HOME = grokHome

    const day = path.join(codexHome, 'sessions', '2026', '12', '22')
    fs.mkdirSync(day, { recursive: true })
    fs.writeFileSync(
      path.join(day, 'rollout-2026-12-22T15-00-34-' + CODEX_ID + '.jsonl'),
      jsonl([
        {
          timestamp: '2026-12-22T07:00:34.000Z',
          type: 'session_meta',
          payload: { cwd: '/repo', timestamp: '2026-12-22T07:00:34.000Z' },
        },
        {
          timestamp: '2026-12-22T07:00:35.000Z',
          type: 'response_item',
          payload: {
            type: 'message',
            role: 'user',
            content: [
              {
                type: 'input_text',
                text: '<environment_context>x</environment_context>',
              },
            ],
          },
        },
        {
          timestamp: '2026-12-22T07:00:36.000Z',
          type: 'response_item',
          payload: {
            type: 'message',
            role: 'user',
            content: [{ type: 'input_text', text: 'please fix' }],
          },
        },
        {
          timestamp: '2026-12-22T07:00:37.000Z',
          type: 'response_item',
          payload: {
            type: 'function_call',
            name: 'shell',
            call_id: 'c1',
            arguments: '{"command":"env"}',
          },
        },
        {
          timestamp: '2026-12-22T07:00:38.000Z',
          type: 'response_item',
          payload: {
            type: 'function_call_output',
            call_id: 'c1',
            output:
              'token sk-abcdefghijklmnop1234 and Authorization: Bearer abcdefgh12345678 and ghp_' +
              'a'.repeat(30),
          },
        },
        {
          timestamp: '2026-12-22T07:00:39.000Z',
          type: 'response_item',
          payload: {
            type: 'message',
            role: 'assistant',
            content: [{ type: 'output_text', text: 'done' }],
          },
        },
      ]),
    )

    const archived = path.join(codexHome, 'archived_sessions')
    fs.mkdirSync(archived, { recursive: true })
    const archivedText = jsonl([
      {
        timestamp: '2026-12-20T07:00:36.000Z',
        type: 'response_item',
        payload: {
          type: 'message',
          role: 'assistant',
          content: [{ type: 'output_text', text: 'archived reply' }],
        },
      },
    ])
    fs.writeFileSync(
      path.join(
        archived,
        'rollout-2026-12-20T15-00-34-' + CODEX_ARCHIVED_ID + '.jsonl.zst',
      ),
      zlib.zstdCompressSync(Buffer.from(archivedText)),
    )

    const grokGroup = path.join(
      grokHome,
      'sessions',
      encodeURIComponent('/work/tree'),
    )
    const grokDir = path.join(grokGroup, GROK_ID)
    fs.mkdirSync(grokDir, { recursive: true })
    fs.writeFileSync(
      path.join(grokDir, 'summary.json'),
      JSON.stringify({
        info: { cwd: '/work/tree' },
        generated_title: 'Grok task',
        created_at: '2026-12-22T07:24:18.000Z',
      }),
    )
    fs.writeFileSync(
      path.join(grokDir, 'updates.jsonl'),
      jsonl([
        {
          timestamp: 1797924259,
          params: {
            update: {
              sessionUpdate: 'user_message_chunk',
              content: { type: 'text', text: 'hello grok' },
            },
          },
        },
        {
          timestamp: 1797924260,
          params: {
            update: {
              sessionUpdate: 'tool_call',
              toolCallId: 't1',
              title: 'read_file',
              rawInput: { target_file: 'a.ts' },
            },
          },
        },
        {
          timestamp: 1797924261,
          params: {
            update: {
              sessionUpdate: 'tool_call_update',
              toolCallId: 't1',
              status: 'completed',
              content: [
                {
                  type: 'content',
                  content: { type: 'text', text: 'file body' },
                },
              ],
            },
          },
        },
        {
          timestamp: 1797924262,
          params: {
            update: {
              sessionUpdate: 'agent_message_chunk',
              content: { type: 'text', text: 'grok reply' },
            },
          },
        },
      ]),
    )
    const chatDir = path.join(grokGroup, GROK_CHAT_ID)
    fs.mkdirSync(chatDir, { recursive: true })
    fs.writeFileSync(
      path.join(chatDir, 'chat_history.jsonl'),
      jsonl([
        {
          type: 'user',
          content: '<user_query>\nfrom chat history\n</user_query>',
          prompt_index: 0,
        },
        { type: 'assistant', content: 'chat reply' },
      ]),
    )
  })

  afterEach(() => {
    if (prev.codex === undefined) delete process.env.SP_CODEX_HOME
    else process.env.SP_CODEX_HOME = prev.codex
    if (prev.grok === undefined) delete process.env.SP_GROK_HOME
    else process.env.SP_GROK_HOME = prev.grok
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('reads a codex rollout from sessions/YYYY/MM/DD and redacts secrets', () => {
    const h = readAgentSession('codex', CODEX_ID)
    expect(h?.found).toBe(true)
    expect(h?.cwd).toBe('/repo')
    expect(h?.entries.map((e) => e.role)).toEqual([
      'user',
      'tool_call',
      'tool_result',
      'assistant',
    ])
    expect(h?.entries[0].text).toBe('please fix')
    expect(h?.entries[2].name).toBe('shell')
    const out = h?.entries[2].text ?? ''
    expect(out).toContain('[REDACTED]')
    expect(out).not.toContain('sk-abcdefghijklmnop1234')
    expect(out).not.toContain('abcdefgh12345678')
    expect(out).not.toContain('ghp_' + 'a'.repeat(30))
  })

  it('reads an archived codex .jsonl.zst transcript', () => {
    const h = readAgentSession('codex', CODEX_ARCHIVED_ID)
    expect(h?.found).toBe(true)
    expect(h?.file?.endsWith('.jsonl.zst')).toBe(true)
    expect(h?.entries.map((e) => e.text)).toEqual(['archived reply'])
  })

  it('reads grok updates.jsonl and falls back to chat_history.jsonl', () => {
    const h = readAgentSession('grok', GROK_ID)
    expect(h?.found).toBe(true)
    expect(h?.title).toBe('Grok task')
    expect(h?.cwd).toBe('/work/tree')
    expect(h?.entries.map((e) => [e.role, e.text])).toEqual([
      ['user', 'hello grok'],
      ['tool_call', JSON.stringify({ target_file: 'a.ts' })],
      ['tool_result', 'file body'],
      ['assistant', 'grok reply'],
    ])

    const chat = readAgentSession('grok', GROK_CHAT_ID)
    expect(chat?.found).toBe(true)
    expect(chat?.file?.endsWith('chat_history.jsonl')).toBe(true)
    expect(chat?.entries.map((e) => [e.role, e.text])).toEqual([
      ['user', 'from chat history'],
      ['assistant', 'chat reply'],
    ])
  })

  it('caps very long transcripts to the most recent entries', () => {
    const day = path.join(codexHome, 'sessions', '2026', '12', '21')
    fs.mkdirSync(day, { recursive: true })
    const id = '01a29c8d-2222-7000-8000-00000000cccc'
    const rows = Array.from({ length: 1000 }, (_, i) => ({
      timestamp: '2026-12-21T00:00:00.000Z',
      type: 'response_item',
      payload: {
        type: 'message',
        role: 'assistant',
        content: [{ type: 'output_text', text: 'msg ' + i }],
      },
    }))
    fs.writeFileSync(
      path.join(day, 'rollout-2026-12-21T00-00-00-' + id + '.jsonl'),
      jsonl(rows),
    )
    const h = readAgentSession('codex', id)
    expect(h?.totalEntries).toBe(1000)
    expect(h?.entries.length).toBeLessThanOrEqual(800)
    expect(h?.truncated).toBe(true)
    expect(h?.entries.at(-1)?.text).toBe('msg 999')
  })

  it('returns null for invalid kind/id and found:false for missing sessions', () => {
    expect(readAgentSession('claude', CODEX_ID)).toBeNull()
    expect(readAgentSession('codex', '../../etc/passwd')).toBeNull()
    expect(readAgentSession('codex', 'bad id!')).toBeNull()
    const missing = readAgentSession(
      'codex',
      '00000000-0000-0000-0000-000000000000',
    )
    expect(missing?.found).toBe(false)
  })

  it('rejects symlinked session files and directories that escape the roots', () => {
    const outside = path.join(tmp, 'outside')
    fs.mkdirSync(outside, { recursive: true })
    const secretId = '01a29c8d-3333-7000-8000-00000000dddd'
    fs.writeFileSync(
      path.join(outside, 'rollout-2026-12-22T00-00-00-' + secretId + '.jsonl'),
      jsonl([
        {
          type: 'response_item',
          payload: {
            type: 'message',
            role: 'assistant',
            content: [{ type: 'output_text', text: 'outside secret' }],
          },
        },
      ]),
    )
    const day = path.join(codexHome, 'sessions', '2026', '12', '22')
    fs.symlinkSync(
      path.join(outside, 'rollout-2026-12-22T00-00-00-' + secretId + '.jsonl'),
      path.join(day, 'rollout-2026-12-22T00-00-00-' + secretId + '.jsonl'),
    )
    expect(readAgentSession('codex', secretId)?.found).toBe(false)

    const grokSecret = '01a29ca3-4444-7000-8000-00000000eeee'
    const outsideGrok = path.join(outside, grokSecret)
    fs.mkdirSync(outsideGrok)
    fs.writeFileSync(
      path.join(outsideGrok, 'chat_history.jsonl'),
      jsonl([{ type: 'assistant', content: 'outside grok' }]),
    )
    fs.symlinkSync(
      outsideGrok,
      path.join(
        grokHome,
        'sessions',
        encodeURIComponent('/work/tree'),
        grokSecret,
      ),
    )
    expect(readAgentSession('grok', grokSecret)?.found).toBe(false)
  })
})
