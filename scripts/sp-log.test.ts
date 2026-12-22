import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const SCRIPT = path.resolve(process.cwd(), 'scripts/sp-log.mjs')

function runCli(args: string[], input?: string): string {
  return execFileSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8',
    input,
  })
}

describe('scripts/sp-log.mjs', () => {
  let tmpDir: string

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-log-cli-'))
  })

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  it('writes project, run status, step logs, and artifacts atomically', () => {
    runCli([
      'init',
      '--workspace',
      tmpDir,
      '--project',
      'demo-cli',
      '--run',
      'r-001',
      '--title',
      'CLI Workflow Test',
      '--branch',
      'feat/demo',
      '--actor',
      'codex',
      '--tags',
      'custom,ci',
    ])

    runCli([
      'start',
      '--workspace',
      tmpDir,
      '--project',
      'demo-cli',
      '--run',
      'r-001',
      '--step',
      '01-verify',
      '--stage',
      'verify',
      '--stage-label',
      '自动验证',
      '--title',
      'Run vitest',
      '--tool',
      'vitest',
    ])

    runCli([
      'append',
      '--workspace',
      tmpDir,
      '--project',
      'demo-cli',
      '--run',
      'r-001',
      '--step',
      '01-verify',
      '--text',
      'PASS 12 tests',
    ])

    runCli(
      [
        'attach-artifact',
        '--workspace',
        tmpDir,
        '--project',
        'demo-cli',
        '--run',
        'r-001',
        '--step',
        '01-verify',
        '--name',
        'report.md',
      ],
      '# Report\n\n- [x] All passed\n',
    )

    runCli([
      'finish',
      '--workspace',
      tmpDir,
      '--project',
      'demo-cli',
      '--run',
      'r-001',
      '--step',
      '01-verify',
      '--status',
      'pass',
      '--exit-code',
      '0',
      '--summary',
      '12 tests passed',
      '--commit',
      'abc123..def456',
    ])

    runCli([
      'run-status',
      '--workspace',
      tmpDir,
      '--project',
      'demo-cli',
      '--run',
      'r-001',
      '--status',
      'pass',
      '--summary',
      'Pipeline succeeded',
    ])

    const runDir = path.join(tmpDir, 'projects', 'demo-cli', 'runs', 'r-001')
    const status = JSON.parse(
      fs.readFileSync(path.join(runDir, 'status.json'), 'utf8'),
    )
    expect(status.status).toBe('pass')
    expect(status.summary).toBe('Pipeline succeeded')
    expect(status.steps[0].stageLabel).toBe('自动验证')
    expect(status.steps[0].exitCode).toBe(0)
    expect(status.steps[0].artifacts).toEqual(['artifacts/report.md'])

    const logText = fs.readFileSync(
      path.join(runDir, 'steps', '01-verify.log'),
      'utf8',
    )
    expect(logText).toContain('PASS 12 tests')

    const artifactText = fs.readFileSync(
      path.join(runDir, 'artifacts', 'report.md'),
      'utf8',
    )
    expect(artifactText).toContain('All passed')
  })

  it('rejects path traversal in project or step slugs', () => {
    expect(() =>
      runCli([
        'init',
        '--workspace',
        tmpDir,
        '--project',
        '../escape',
        '--run',
        'r1',
      ]),
    ).toThrow()
  })
})
