import { describe, expect, it } from 'vitest'
import {
  buildPipelineStages,
  parseProjectConfig,
  parseStatusJson,
} from './parsers'

describe('workflow parsers', () => {
  it('parses custom stages from project.json and status.json dynamically', () => {
    const project = parseProjectConfig(
      JSON.stringify({
        id: 'custom-app',
        name: 'Custom App',
        stages: [
          { key: 'triage', label: '需求澄清', order: 1 },
          { key: 'ship', label: '发布验收', order: 3 },
        ],
      }),
      'custom-app',
    )

    const run = parseStatusJson(
      JSON.stringify({
        id: 'run-01',
        title: 'Custom Pipeline Test',
        status: 'running',
        steps: [
          {
            id: 's1',
            ottyPaneId: ' p_A_2 ',
            ottyTabId: ' t_B_3 ',
            stage: 'triage',
            title: 'Clarify scope',
            tool: 'codex',
            status: 'pass',
            durationMs: 1200,
          },
          {
            id: 's2',
            ottyPaneId: 'p_?bad',
            ottyTabId: 123,
            stage: 'sandbox-e2e',
            stageLabel: '沙箱端到端',
            title: 'Run browser check',
            tool: 'playwright',
            status: 'running',
            durationMs: 3400,
          },
          {
            id: 's3',
            stage: 'ship',
            title: 'Tag release',
            tool: 'git',
            status: 'pending',
          },
        ],
      }),
      {
        projectKey: 'custom-app',
        project,
        source: 'local',
        runId: 'run-01',
        mtimeIso: '2026-12-22T06:00:00Z',
      },
    )

    expect(
      run.stages.map((s) => ({ key: s.key, label: s.label, status: s.status })),
    ).toEqual([
      { key: 'triage', label: '需求澄清', status: 'pass' },
      { key: 'ship', label: '发布验收', status: 'pending' },
      { key: 'sandbox-e2e', label: '沙箱端到端', status: 'running' },
    ])
    expect(
      run.steps.map(({ ottyPaneId, ottyTabId }) => [ottyPaneId, ottyTabId]),
    ).toEqual([
      ['p_A_2', 't_B_3'],
      [null, null],
      [null, null],
    ])
    expect(run.passedStepCount).toBe(1)
    expect(run.runningStepCount).toBe(1)
  })

  it('handles malformed status.json gracefully without throwing', () => {
    const run = parseStatusJson('{ broken json', {
      projectKey: 'broken',
      project: { id: 'broken', name: 'Broken' },
      source: 'local',
      runId: 'bad-run',
      mtimeIso: '2026-12-22T06:00:00Z',
    })

    expect(run.status).toBe('fail')
    expect(run.tags).toContain('invalid-json')
    expect(run.steps).toEqual([])
  })

  it('aggregates multiple steps per stage with fail/blocked priority', () => {
    const stages = buildPipelineStages([
      {
        id: '1',
        stage: 'execute',
        title: 'Task 1',
        tool: 'codex',
        status: 'pass',
        durationMs: 1000,
        artifacts: [],
      },
      {
        id: '2',
        stage: 'execute',
        title: 'Task 2',
        tool: 'grok-build',
        status: 'fail',
        durationMs: 2500,
        artifacts: [],
      },
    ])

    expect(stages).toHaveLength(1)
    expect(stages[0]?.status).toBe('fail')
    expect(stages[0]?.durationMs).toBe(3500)
    expect(stages[0]?.tools).toEqual(['codex', 'grok-build'])
    expect(stages[0]?.passedCount).toBe(1)
    expect(stages[0]?.totalCount).toBe(2)
  })
})

describe('persistent services', () => {
  const parse = (...items: Record<string, unknown>[]) =>
    parseStatusJson(
      JSON.stringify({
        steps: items.map((item) => ({
          stage: 'dev',
          startedAt: '2020-01-01T00:00:00Z',
          status: 'running',
          ...item,
        })),
      }),
      {
        project: { id: 'app', name: 'App' },
        projectKey: 'app',
        source: 'local',
        runId: 'run',
        mtimeIso: '2020-01-01T00:00:00Z',
      },
    )
  const otty = { tool: 'otty', ottyPaneId: 'p_1' }
  it.each(['running', 'pass'])(
    'does not time an open service with status %s',
    (status) => {
      const run = parse({ kind: 'service', status, durationMs: 1304000 })
      expect(run.steps[0]).toMatchObject({
        kind: 'service',
        durationMs: null,
        status,
      })
      expect(run.stages[0]).toMatchObject({
        kind: 'service',
        durationMs: null,
        passedCount: 1,
        status,
      })
      expect(run.durationMs).toBeNull()
      expect(run.runningStepCount).toBe(0)
      expect(run.passedStepCount).toBe(1)
    },
  )
  it('recognizes historical service bindings and respects explicit tasks', () => {
    const run = parse(
      { ...otty, title: 'Otty 常驻运行 bun run dev (3000)', status: 'pass' },
      { ...otty, title: 'Dev server', kind: 'task' },
      { ...otty, title: 'Test dev server' },
      { ...otty, title: 'Preview' },
      { ...otty, tool: 'codex' },
      { ...otty, ottyPaneId: 'bad' },
    )
    expect(run.steps.map((step) => step.kind)).toEqual([
      'service',
      'task',
      'task',
      'service',
      'task',
      'task',
    ])
    expect(run.steps[1].durationMs).toBeGreaterThan(0)
    expect(run.runningStepCount).toBe(4)
    expect(run.serving).toBeFalsy()
  })
  it('counts ready services without hiding running tasks or failures in a mixed stage', () => {
    const service = { kind: 'service' }
    const busy = parse(service, { kind: 'task', durationMs: 3500 })
    expect(busy.stages[0]).toMatchObject({
      status: 'running',
      kind: 'task',
      passedCount: 1,
      durationMs: 3500,
    })
    expect(parse(service, { status: 'pass' }).stages[0].status).toBe('pass')
    expect(parse(service, { status: 'fail' }).stages[0].status).toBe('fail')
    expect(parse(service).serving).toBe(true)
    const failed = parse({
      ...service,
      status: 'fail',
      endedAt: '2020-01-01T00:00:03Z',
    })
    expect(failed.stages[0]).toMatchObject({
      status: 'fail',
      durationMs: 3000,
      passedCount: 0,
    })
  })

  it('parses valid codex and grok agentSession bindings on steps', () => {
    const run = parseStatusJson(
      JSON.stringify({
        id: 'r-session',
        status: 'pass',
        steps: [
          {
            id: '04-execute',
            stage: 'execute',
            status: 'pass',
            ottyPaneId: 'p_abc_1',
            agentSession: {
              kind: 'codex',
              id: '01a29c8d-4976-76f1-b8dc-c9b17c572d6c',
              cwd: '/repo',
              boundAt: '2026-12-22T08:00:00.000Z',
            },
          },
          {
            id: '05-review',
            stage: 'review',
            status: 'pass',
            agentSession: {
              kind: 'Grok',
              id: '01a29ca3-02e1-7c21-9377-6be067d995f3',
            },
          },
        ],
      }),
      {
        projectKey: 'p',
        project: { id: 'p', name: 'P' },
        source: 'local',
        runId: 'r-session',
        mtimeIso: '2026-12-22T06:00:00Z',
      },
    )
    expect(run.steps[0].agentSession).toEqual({
      kind: 'codex',
      id: '01a29c8d-4976-76f1-b8dc-c9b17c572d6c',
      cwd: '/repo',
      boundAt: '2026-12-22T08:00:00.000Z',
    })
    expect(run.steps[1].agentSession).toEqual({
      kind: 'grok',
      id: '01a29ca3-02e1-7c21-9377-6be067d995f3',
    })
  })

  it('drops invalid agentSession values and keeps legacy steps without the field', () => {
    const run = parseStatusJson(
      JSON.stringify({
        id: 'r-legacy',
        steps: [
          { id: 'a', stage: 'execute', status: 'pass' },
          {
            id: 'b',
            stage: 'execute',
            status: 'pass',
            agentSession: { kind: 'claude', id: '01a29c8d-4976-76f1' },
          },
          {
            id: 'c',
            stage: 'execute',
            status: 'pass',
            agentSession: { kind: 'codex', id: '../../etc/passwd' },
          },
          {
            id: 'd',
            stage: 'execute',
            status: 'pass',
            agentSession: { kind: 'grok', id: 'short' },
          },
          {
            id: 'e',
            stage: 'execute',
            status: 'pass',
            agentSession: 'codex:01a29c8d',
          },
        ],
      }),
      {
        projectKey: 'p',
        project: { id: 'p', name: 'P' },
        source: 'local',
        runId: 'r-legacy',
        mtimeIso: '2026-12-22T06:00:00Z',
      },
    )
    expect(run.steps).toHaveLength(5)
    for (const step of run.steps) expect(step.agentSession ?? null).toBeNull()
    expect(run.steps[0].id).toBe('a')
  })
})
