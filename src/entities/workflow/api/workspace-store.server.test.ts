import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  createProject,
  getRunDetail,
  listProjects,
  listRuns,
  readArtifact,
  readStepLog,
} from './workspace-store.server'

describe('workspace-store.server', () => {
  let tmpDir: string
  const prevEnv = process.env.FLOW_VIEWER_WORKSPACE

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-viewer-test-'))
    process.env.FLOW_VIEWER_WORKSPACE = tmpDir
  })

  afterEach(() => {
    if (prevEnv === undefined) {
      delete process.env.FLOW_VIEWER_WORKSPACE
    } else {
      process.env.FLOW_VIEWER_WORKSPACE = prevEnv
    }
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  it('creates a project, reads runs, step logs, and artifacts strictly inside workspace', () => {
    const project = createProject({
      id: 'my-app',
      name: 'My App',
      defaultBranch: 'main',
      stages: [
        { key: 'triage', label: 'Triage', order: 1 },
        { key: 'verify', label: 'Verify', order: 2 },
      ],
    })

    expect(project.projectKey).toBe('my-app')
    expect(project.source).toBe('local')

    const runDir = path.join(tmpDir, 'projects', 'my-app', 'runs', 'run-1')
    fs.mkdirSync(path.join(runDir, 'steps'), { recursive: true })
    fs.mkdirSync(path.join(runDir, 'artifacts'), { recursive: true })
    fs.writeFileSync(
      path.join(runDir, 'status.json'),
      JSON.stringify({
        id: 'run-1',
        title: 'Smoke Run',
        status: 'pass',
        steps: [
          {
            id: 'verify-1',
            stage: 'verify',
            title: 'Run tests',
            tool: 'vitest',
            status: 'pass',
            exitCode: 0,
            logFile: 'steps/verify-1.log',
            artifacts: ['artifacts/summary.md'],
          },
        ],
      }),
    )
    fs.writeFileSync(
      path.join(runDir, 'steps', 'verify-1.log'),
      'line 1\nline 2\n',
    )
    fs.writeFileSync(
      path.join(runDir, 'artifacts', 'summary.md'),
      '# Summary\n\nAll green.',
    )

    const { projects } = listProjects()
    expect(
      projects.some((p) => p.projectKey === 'my-app' && p.runCount === 1),
    ).toBe(true)

    const runs = listRuns({ projectKey: 'my-app', source: 'local' })
    expect(runs).toHaveLength(1)
    expect(runs[0]?.title).toBe('Smoke Run')

    const detail = getRunDetail('my-app', 'run-1')
    expect(detail?.steps).toHaveLength(1)

    const log = readStepLog('my-app', 'run-1', 'verify-1')
    expect(log?.lines).toEqual(['line 1', 'line 2'])

    const artifact = readArtifact('my-app', 'run-1', 'artifacts/summary.md')
    expect(
      artifact && !('error' in artifact) ? artifact.content : '',
    ).toContain('All green.')

    const traversal = readArtifact('my-app', 'run-1', '../../project.json')
    expect(traversal).toEqual({ error: 'invalid_path' })
  })

  it('rejects invalid project slugs', () => {
    expect(() => createProject({ id: '../escape' })).toThrow()
  })
})
