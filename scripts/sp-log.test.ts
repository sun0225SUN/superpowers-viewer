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

  function readJson(filePath: string) {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'))
  }

  function runDir(project: string, run: string) {
    return path.join(tmpDir, 'projects', project, 'runs', run)
  }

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
      '06-verify',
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
      '06-verify',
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
        '06-verify',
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
      '06-verify',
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

    const dir = runDir('demo-cli', 'r-001')
    const status = readJson(path.join(dir, 'status.json'))
    expect(status.status).toBe('pass')
    expect(status.summary).toBe('Pipeline succeeded')
    // The prefilled SOP step 06-verify is reused in place by --stage verify.
    expect(status.steps).toHaveLength(9)
    const verify = status.steps.find(
      (s: { id: string }) => s.id === '06-verify',
    )
    expect(verify.stageLabel).toBe('自动验证')
    expect(verify.exitCode).toBe(0)
    expect(verify.artifacts).toEqual(['artifacts/report.md'])

    const logText = fs.readFileSync(
      path.join(dir, 'steps', '06-verify.log'),
      'utf8',
    )
    expect(logText).toContain('PASS 12 tests')
    expect(fs.existsSync(path.join(dir, 'steps', '01-verify.log'))).toBe(false)

    const artifactText = fs.readFileSync(
      path.join(dir, 'artifacts', 'report.md'),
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
    expect(() =>
      runCli([
        'init',
        '--workspace',
        tmpDir,
        '--project',
        'ok',
        '--run',
        '../../escape',
      ]),
    ).toThrow()
  })

  it('lists SOP templates and their ordered stages', () => {
    const out = runCli(['templates'])
    expect(out).toContain('standard (default)')
    expect(out).toContain('bugfix')
    expect(out).toContain('ui')
    expect(out).toContain('09-sync')
    expect(out).toContain('缺陷复现')

    const json = JSON.parse(runCli(['templates', '--json']))
    expect(json.default).toBe('standard')
    const byName = Object.fromEntries(
      json.templates.map((t: { name: string; stages: unknown[] }) => [
        t.name,
        t.stages,
      ]),
    )
    expect(byName.standard).toHaveLength(9)
    expect(byName.bugfix).toHaveLength(9)
    expect(byName.ui).toHaveLength(8)
    expect(byName.standard.map((s: { stepId: string }) => s.stepId)).toEqual([
      '01-triage',
      '02-design',
      '03-worktree',
      '04-execute',
      '05-review',
      '06-verify',
      '07-accept',
      '08-ship',
      '09-sync',
    ])
  })

  it('writes template stages into project.json with init-project --template', () => {
    runCli([
      'init-project',
      '--workspace',
      tmpDir,
      '--project',
      'bug-proj',
      '--template',
      'bugfix',
    ])
    const project = readJson(
      path.join(tmpDir, 'projects', 'bug-proj', 'project.json'),
    )
    expect(project.sopTemplate).toBe('bugfix')
    expect(project.stages).toHaveLength(9)
    expect(project.stages[0]).toMatchObject({
      key: 'triage',
      label: '缺陷复现',
      order: 1,
      stepId: '01-triage',
    })

    // Without --template a new project gets the default standard SOP.
    runCli(['init-project', '--workspace', tmpDir, '--project', 'std-proj'])
    const std = readJson(
      path.join(tmpDir, 'projects', 'std-proj', 'project.json'),
    )
    expect(std.sopTemplate).toBe('standard')
    expect(std.stages.map((s: { label: string }) => s.label)).toContain(
      '状态同步',
    )

    expect(() =>
      runCli([
        'init-project',
        '--workspace',
        tmpDir,
        '--project',
        'bad-proj',
        '--template',
        'nope',
      ]),
    ).toThrow()
  })

  it('auto-prefills all 9 standard SOP steps as pending with starter logs', () => {
    runCli([
      'init',
      '--workspace',
      tmpDir,
      '--project',
      'std',
      '--run',
      'r1',
      '--title',
      'Standard run',
    ])
    const dir = runDir('std', 'r1')
    const status = readJson(path.join(dir, 'status.json'))
    expect(status.sopTemplate).toBe('standard')
    expect(status.steps).toHaveLength(9)
    expect(
      status.steps.every((s: { status: string }) => s.status === 'pending'),
    ).toBe(true)
    for (const step of status.steps) {
      const log = fs.readFileSync(path.join(dir, step.logFile), 'utf8')
      expect(log).toContain('pending')
      expect(log).toContain('superpowers 参考')
      expect(log).toContain('检查清单')
    }
  })

  it('honors project.json custom stages when --template is omitted', () => {
    const projectDir = path.join(tmpDir, 'projects', 'custom')
    fs.mkdirSync(projectDir, { recursive: true })
    fs.writeFileSync(
      path.join(projectDir, 'project.json'),
      JSON.stringify({
        id: 'custom',
        name: 'custom',
        stages: [
          { key: 'build', label: '构建', order: 2 },
          { key: 'lint', label: '检查', order: 1 },
          { key: 'deploy', label: '部署', order: 3 },
        ],
      }),
    )
    runCli([
      'init',
      '--workspace',
      tmpDir,
      '--project',
      'custom',
      '--run',
      'r1',
    ])
    const status = readJson(path.join(runDir('custom', 'r1'), 'status.json'))
    expect(status.steps.map((s: { id: string }) => s.id)).toEqual([
      '01-lint',
      '02-build',
      '03-deploy',
    ])
    expect(status.steps[0].stageLabel).toBe('检查')

    // Explicit --template overrides project stages.
    runCli([
      'init',
      '--workspace',
      tmpDir,
      '--project',
      'custom',
      '--run',
      'r2',
      '--template',
      'ui',
    ])
    const ui = readJson(path.join(runDir('custom', 'r2'), 'status.json'))
    expect(ui.sopTemplate).toBe('ui')
    expect(ui.steps).toHaveLength(8)
  })

  it('creates zero steps with init --empty', () => {
    runCli([
      'init',
      '--workspace',
      tmpDir,
      '--project',
      'empty',
      '--run',
      'r1',
      '--empty',
    ])
    const dir = runDir('empty', 'r1')
    expect(readJson(path.join(dir, 'status.json')).steps).toEqual([])
    expect(fs.readdirSync(path.join(dir, 'steps'))).toEqual([])
  })

  it('does not overwrite existing steps when init is re-run', () => {
    runCli(['init', '--workspace', tmpDir, '--project', 're', '--run', 'r1'])
    runCli([
      'start',
      '--workspace',
      tmpDir,
      '--project',
      're',
      '--run',
      'r1',
      '--step',
      '01-triage',
      '--stage',
      'triage',
    ])
    runCli(['init', '--workspace', tmpDir, '--project', 're', '--run', 'r1'])
    const status = readJson(path.join(runDir('re', 'r1'), 'status.json'))
    expect(status.steps).toHaveLength(9)
    expect(status.steps[0].status).toBe('running')
  })

  it('saves Otty bindings on start and preserves them through append and finish', () => {
    runCli(['init', '--workspace', tmpDir, '--project', 'otty', '--run', 'r1'])
    runCli([
      'start',
      '--workspace',
      tmpDir,
      '--project',
      'otty',
      '--run',
      'r1',
      '--step',
      '04-execute',
      '--stage',
      'execute',
      '--otty-tab',
      't_1a29c7fec38_1',
      '--otty-pane',
      'p_1a29c8cb1ea_2',
    ])
    runCli([
      'append',
      '--workspace',
      tmpDir,
      '--project',
      'otty',
      '--run',
      'r1',
      '--step',
      '04-execute',
      '--text',
      'working',
    ])
    // Follow-up start without Otty flags must keep the binding.
    runCli([
      'start',
      '--workspace',
      tmpDir,
      '--project',
      'otty',
      '--run',
      'r1',
      '--step',
      '04-execute',
      '--stage',
      'execute',
    ])
    runCli([
      'finish',
      '--workspace',
      tmpDir,
      '--project',
      'otty',
      '--run',
      'r1',
      '--step',
      '04-execute',
      '--status',
      'pass',
    ])
    const status = readJson(path.join(runDir('otty', 'r1'), 'status.json'))
    const execute = status.steps.filter(
      (s: { stage: string }) => s.stage === 'execute',
    )
    expect(execute).toHaveLength(1)
    expect(execute[0]).toMatchObject({
      id: '04-execute',
      status: 'pass',
      ottyTabId: 't_1a29c7fec38_1',
      ottyPaneId: 'p_1a29c8cb1ea_2',
    })
  })

  it('starts a prefilled step in place when only the stage matches', () => {
    runCli(['init', '--workspace', tmpDir, '--project', 'stage', '--run', 'r1'])
    runCli([
      'start',
      '--workspace',
      tmpDir,
      '--project',
      'stage',
      '--run',
      'r1',
      '--step',
      'review-pass-1',
      '--stage',
      'review',
    ])
    const status = readJson(path.join(runDir('stage', 'r1'), 'status.json'))
    expect(status.steps).toHaveLength(9)
    expect(status.steps[4]).toMatchObject({
      id: '05-review',
      status: 'running',
    })
  })

  it('supports finish --status skipped', () => {
    runCli(['init', '--workspace', tmpDir, '--project', 'skip', '--run', 'r1'])
    runCli([
      'finish',
      '--workspace',
      tmpDir,
      '--project',
      'skip',
      '--run',
      'r1',
      '--step',
      '09-sync',
      '--status',
      'skipped',
    ])
    const status = readJson(path.join(runDir('skip', 'r1'), 'status.json'))
    expect(status.steps[8].status).toBe('skipped')
  })

  it('rejects invalid Otty ids', () => {
    runCli(['init', '--workspace', tmpDir, '--project', 'bad', '--run', 'r1'])
    expect(() =>
      runCli([
        'start',
        '--workspace',
        tmpDir,
        '--project',
        'bad',
        '--run',
        'r1',
        '--step',
        '04-execute',
        '--stage',
        'execute',
        '--otty-pane',
        'pane-1',
      ]),
    ).toThrow()
    expect(() =>
      runCli([
        'start',
        '--workspace',
        tmpDir,
        '--project',
        'bad',
        '--run',
        'r1',
        '--step',
        '04-execute',
        '--stage',
        'execute',
        '--otty-tab',
        '../../t_x',
      ]),
    ).toThrow()
    const status = readJson(path.join(runDir('bad', 'r1'), 'status.json'))
    expect(status.steps[3].status).toBe('pending')
  })
})

describe('scripts/sp-log.mjs agent sessions', () => {
  let tmpDir: string
  let fakeOtty: string

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-log-session-'))
    fakeOtty = path.join(tmpDir, 'fake-otty.mjs')
    fs.writeFileSync(
      fakeOtty,
      [
        '#!/usr/bin/env node',
        'const panes = [',
        "  { id: 'p_codex_1', agent: 'Codex', agent_session_id: '01a29c8d-4976-76f1-b8dc-c9b17c572d6c', cwd: '/repo' },",
        "  { id: 'p_grok_3', agent: 'Grok Build', agent_session_id: '01a29ca3-02e1-7c21-9377-6be067d995f3', cwd: '/wt' },",
        "  { id: 'p_shell_9', agent: '', agent_session_id: '', cwd: '/repo' },",
        ']',
        "process.stdout.write(JSON.stringify({ command: 'pane list', data: panes }))",
      ].join('\n'),
    )
    fs.chmodSync(fakeOtty, 0o755)
  })

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  function cli(args: string[], ottyBin: string = fakeOtty) {
    return execFileSync(
      process.execPath,
      [SCRIPT, ...args, '--workspace', tmpDir],
      {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, SP_OTTY_BIN: ottyBin },
      },
    )
  }

  function step(project: string, run: string, id: string) {
    const status = JSON.parse(
      fs.readFileSync(
        path.join(tmpDir, 'projects', project, 'runs', run, 'status.json'),
        'utf8',
      ),
    )
    return status.steps.find((s: { id: string }) => s.id === id)
  }

  it('auto-detects the pane agent session on start --otty-pane and keeps it on append/finish', () => {
    cli(['init', '--project', 'sess', '--run', 'r1'])
    cli([
      'start',
      '--project',
      'sess',
      '--run',
      'r1',
      '--step',
      '04-execute',
      '--stage',
      'execute',
      '--otty-tab',
      't_grok_3',
      '--otty-pane',
      'p_grok_3',
    ])
    expect(step('sess', 'r1', '04-execute').agentSession).toMatchObject({
      kind: 'grok',
      id: '01a29ca3-02e1-7c21-9377-6be067d995f3',
      cwd: '/wt',
    })
    cli([
      'append',
      '--project',
      'sess',
      '--run',
      'r1',
      '--step',
      '04-execute',
      '--text',
      'x',
    ])
    cli([
      'finish',
      '--project',
      'sess',
      '--run',
      'r1',
      '--step',
      '04-execute',
      '--status',
      'pass',
    ])
    expect(step('sess', 'r1', '04-execute')).toMatchObject({
      status: 'pass',
      ottyPaneId: 'p_grok_3',
      agentSession: {
        kind: 'grok',
        id: '01a29ca3-02e1-7c21-9377-6be067d995f3',
      },
    })
  })

  it('accepts --agent-session and --agent/--agent-session-id explicitly', () => {
    cli(['init', '--project', 'sess', '--run', 'r2'])
    cli([
      'start',
      '--project',
      'sess',
      '--run',
      'r2',
      '--step',
      '04-execute',
      '--stage',
      'execute',
      '--agent-session',
      'codex:01a29c8d-4976-76f1-b8dc-c9b17c572d6c',
    ])
    expect(step('sess', 'r2', '04-execute').agentSession).toMatchObject({
      kind: 'codex',
      id: '01a29c8d-4976-76f1-b8dc-c9b17c572d6c',
    })
    cli([
      'start',
      '--project',
      'sess',
      '--run',
      'r2',
      '--step',
      '05-review',
      '--stage',
      'review',
      '--agent',
      'grok',
      '--agent-session-id',
      '01a29ca3-02e1-7c21-9377-6be067d995f3',
    ])
    expect(step('sess', 'r2', '05-review').agentSession).toMatchObject({
      kind: 'grok',
      id: '01a29ca3-02e1-7c21-9377-6be067d995f3',
    })
    // Later finish without session flags keeps the binding.
    cli([
      'finish',
      '--project',
      'sess',
      '--run',
      'r2',
      '--step',
      '04-execute',
      '--status',
      'pass',
    ])
    expect(step('sess', 'r2', '04-execute').agentSession.id).toBe(
      '01a29c8d-4976-76f1-b8dc-c9b17c572d6c',
    )
  })

  it('bind-session attaches the session from the stored ottyPaneId or explicit flags without changing status', () => {
    cli(['init', '--project', 'sess', '--run', 'r3', '--empty'])
    // Simulate a legacy step bound only to an Otty pane.
    const statusPath = path.join(
      tmpDir,
      'projects',
      'sess',
      'runs',
      'r3',
      'status.json',
    )
    const doc = JSON.parse(fs.readFileSync(statusPath, 'utf8'))
    doc.steps = [
      {
        id: '04-execute',
        stage: 'execute',
        status: 'pass',
        ottyPaneId: 'p_codex_1',
        ottyTabId: 't_codex_1',
      },
      { id: '05-review', stage: 'review', status: 'blocked' },
    ]
    fs.writeFileSync(statusPath, JSON.stringify(doc))

    const out = cli([
      'bind-session',
      '--project',
      'sess',
      '--run',
      'r3',
      '--step',
      '04-execute',
    ])
    expect(out).toContain('codex:01a29c8d-4976-76f1-b8dc-c9b17c572d6c')
    expect(step('sess', 'r3', '04-execute')).toMatchObject({
      status: 'pass',
      ottyPaneId: 'p_codex_1',
      agentSession: {
        kind: 'codex',
        id: '01a29c8d-4976-76f1-b8dc-c9b17c572d6c',
      },
    })

    cli([
      'bind',
      '--project',
      'sess',
      '--run',
      'r3',
      '--step',
      '05-review',
      '--agent-session',
      'grok:01a29ca3-02e1-7c21-9377-6be067d995f3',
    ])
    expect(step('sess', 'r3', '05-review')).toMatchObject({
      status: 'blocked',
      agentSession: {
        kind: 'grok',
        id: '01a29ca3-02e1-7c21-9377-6be067d995f3',
      },
    })
  })

  it('rejects invalid session kinds and ids', () => {
    cli(['init', '--project', 'sess', '--run', 'r4'])
    for (const bad of [
      ['--agent-session', 'claude:01a29c8d-4976-76f1-b8dc-c9b17c572d6c'],
      ['--agent-session', 'codex:../../etc/passwd'],
      ['--agent-session', 'codex:zz'],
      ['--agent-session', 'no-colon'],
      ['--agent', 'codex', '--agent-session-id', 'bad/id'],
    ]) {
      expect(() =>
        cli([
          'start',
          '--project',
          'sess',
          '--run',
          'r4',
          '--step',
          '04-execute',
          '--stage',
          'execute',
          ...bad,
        ]),
      ).toThrow()
    }
    expect(step('sess', 'r4', '04-execute').status).toBe('pending')
    expect(step('sess', 'r4', '04-execute').agentSession).toBeUndefined()
  })

  it('falls back gracefully when Otty is unavailable or the pane has no agent session', () => {
    cli(['init', '--project', 'sess', '--run', 'r5'])
    cli(
      [
        'start',
        '--project',
        'sess',
        '--run',
        'r5',
        '--step',
        '04-execute',
        '--stage',
        'execute',
        '--otty-pane',
        'p_codex_1',
      ],
      path.join(tmpDir, 'missing-otty'),
    )
    expect(step('sess', 'r5', '04-execute')).toMatchObject({
      status: 'running',
      ottyPaneId: 'p_codex_1',
    })
    expect(step('sess', 'r5', '04-execute').agentSession).toBeUndefined()

    cli([
      'start',
      '--project',
      'sess',
      '--run',
      'r5',
      '--step',
      '03-worktree',
      '--stage',
      'worktree',
      '--otty-pane',
      'p_shell_9',
    ])
    expect(step('sess', 'r5', '03-worktree').agentSession).toBeUndefined()

    // Explicit binding still works after the pane is gone.
    cli([
      'bind-session',
      '--project',
      'sess',
      '--run',
      'r5',
      '--step',
      '04-execute',
      '--agent-session',
      'codex:01a29c8d-4976-76f1-b8dc-c9b17c572d6c',
    ])
    expect(step('sess', 'r5', '04-execute').agentSession.id).toBe(
      '01a29c8d-4976-76f1-b8dc-c9b17c572d6c',
    )
  })
})
