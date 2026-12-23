import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import zhMessages from '../../../../messages/zh.json'
import { DashboardPage } from './dashboard-page'

vi.mock('@/features/language', () => ({
  LanguageToggle: () => <button type='button'>Lang</button>,
}))

vi.mock('@/features/theme', () => ({
  ThemeToggle: () => <button type='button'>Theme</button>,
}))

describe('DashboardPage', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL) => {
        const url = String(input)
        if (url.startsWith('/api/projects')) {
          return new Response(
            JSON.stringify({
              workspaceDir: '/tmp/workspace',
              projects: [
                {
                  id: 'sample-pipeline',
                  projectKey: 'demo:sample-pipeline',
                  name: 'Sample Pipeline',
                  source: 'demo',
                  runCount: 1,
                  latestRunStatus: 'fail',
                  latestRunAt: '2026-12-22T06:05:18.000Z',
                },
              ],
            }),
            { status: 200 },
          )
        }
        if (url.startsWith('/api/runs/demo%3Asample-pipeline/r-1/logs/s-1')) {
          return new Response(
            JSON.stringify({
              projectKey: 'demo:sample-pipeline',
              runId: 'r-1',
              stepId: 's-1',
              logFile: 'steps/s-1.log',
              lines: ['Process exited with code 1'],
              totalLines: 1,
              offset: 0,
              truncated: false,
              byteSize: 25,
            }),
            { status: 200 },
          )
        }
        if (url.startsWith('/api/runs/demo%3Asample-pipeline/r-1')) {
          return new Response(
            JSON.stringify({
              id: 'r-1',
              projectKey: 'demo:sample-pipeline',
              projectId: 'sample-pipeline',
              projectName: 'Sample Pipeline',
              source: 'demo',
              title: 'E2E Failure Demo',
              branch: 'fix/stream',
              status: 'fail',
              durationMs: 4200,
              summary: 'Failed at e2e stage',
              tags: ['demo'],
              stepCount: 1,
              passedStepCount: 0,
              failedStepCount: 1,
              runningStepCount: 0,
              blockedStepCount: 0,
              updatedAt: '2026-12-22T06:05:18.000Z',
              stages: [
                {
                  key: 'e2e',
                  label: '端到端验证',
                  status: 'fail',
                  stepIds: ['s-1'],
                  tools: ['playwright'],
                  durationMs: 4200,
                  passedCount: 0,
                  totalCount: 1,
                },
              ],
              steps: [
                {
                  id: 's-1',
                  stage: 'e2e',
                  title: 'Run Playwright',
                  tool: 'playwright',
                  status: 'fail',
                  exitCode: 1,
                  durationMs: 4200,
                  summary: '1 test failed',
                  logFile: 'steps/s-1.log',
                  artifacts: [],
                },
              ],
            }),
            { status: 200 },
          )
        }
        if (url.startsWith('/api/runs')) {
          return new Response(
            JSON.stringify({
              runs: [
                {
                  id: 'r-1',
                  projectKey: 'demo:sample-pipeline',
                  projectId: 'sample-pipeline',
                  projectName: 'Sample Pipeline',
                  source: 'demo',
                  title: 'E2E Failure Demo',
                  branch: 'fix/stream',
                  status: 'fail',
                  durationMs: 4200,
                  summary: 'Failed at e2e stage',
                  tags: ['demo'],
                  stepCount: 1,
                  passedStepCount: 0,
                  failedStepCount: 1,
                  runningStepCount: 0,
                  blockedStepCount: 0,
                  updatedAt: '2026-12-22T06:05:18.000Z',
                },
              ],
            }),
            { status: 200 },
          )
        }
        return new Response('{}', { status: 404 })
      }),
    )
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('renders pipeline stage graph and auto-expands failed step logs', async () => {
    render(
      <NextIntlClientProvider locale='zh' messages={zhMessages}>
        <DashboardPage />
      </NextIntlClientProvider>,
    )

    await waitFor(() => {
      expect(screen.getAllByText('E2E Failure Demo').length).toBeGreaterThan(0)
    })

    await waitFor(() => {
      expect(screen.getAllByText('端到端验证').length).toBeGreaterThan(0)
      expect(screen.getByText('Run Playwright')).toBeTruthy()
      expect(screen.getByText('Process exited with code 1')).toBeTruthy()
    })
    fireEvent.change(screen.getByPlaceholderText(zhMessages.step.searchLogs), {
      target: { value: 'exited' },
    })
    expect(screen.getByText('exited').tagName).toBe('MARK')
    expect(screen.getByText('1 行匹配')).toBeTruthy()
    fireEvent.click(screen.getByText(zhMessages.detail.collapseAll))
    expect(screen.queryByText('exited')).toBeNull()
    const stage = screen.getByRole('button', { name: /端到端验证 · 失败/ })
    fireEvent.click(stage)
    expect(await screen.findByText('exited')).toBeTruthy()
    expect(stage.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(stage)
    expect(stage.getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByText('exited')).toBeTruthy()
    fireEvent.click(
      screen.getByRole('button', { name: '端到端验证 · 全部展开' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Run Playwright' }))
    expect(
      screen.getByRole('combobox', { name: zhMessages.console.steps })
        .textContent,
    ).toContain('1 · Run Playwright')
  })

  it('opens the status list from the keyboard and requests the selected filter', async () => {
    render(
      <NextIntlClientProvider locale='zh' messages={zhMessages}>
        <DashboardPage />
      </NextIntlClientProvider>,
    )
    await screen.findByText('Process exited with code 1')
    expect(document.querySelector('select')).toBeNull()
    const status = screen.getByRole('combobox', {
      name: zhMessages.console.status,
    })
    fireEvent.keyDown(status, { key: 'ArrowDown' })
    const pass = await screen.findByRole('option', {
      name: zhMessages.status.pass,
    })
    fireEvent.pointerDown(pass)
    fireEvent.click(pass)
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith('/api/runs?status=pass', {
        cache: 'no-store',
      }),
    )
  })
})
