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
            stage: 'triage',
            title: 'Clarify scope',
            tool: 'codex',
            status: 'pass',
            durationMs: 1200,
          },
          {
            id: 's2',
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
