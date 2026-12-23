import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'
import type { PipelineStageNode } from '@/entities/workflow'
import messages from '../../../../messages/en.json'
import { PipelineGraph } from './pipeline-graph'

afterEach(cleanup)

it('groups steps by stage and selects individual branches without selecting the parent', () => {
  const select = vi.fn()
  render(
    <NextIntlClientProvider locale='en' messages={messages}>
      <PipelineGraph
        stages={[
          {
            key: 'test',
            label: 'Verify',
            stepIds: ['a', 'b'],
            status: 'running',
            tools: ['vitest'],
            durationMs: 1500,
            passedCount: 1,
            totalCount: 2,
          },
        ]}
        steps={[
          {
            id: 'a',
            stage: 'test',
            title: 'Unit',
            status: 'pass',
            artifacts: [],
          },
          {
            id: 'b',
            stage: 'test',
            title: 'Browser',
            status: 'running',
            artifacts: [],
          },
        ]}
        activeStageKey='test'
        onSelectStage={select}
      />
    </NextIntlClientProvider>,
  )
  expect(
    screen.getByText('1/2').closest('button')?.querySelector('.animate-spin'),
  ).toBeTruthy()
  expect(screen.getByText('1/2')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Browser' }))
  expect(select).toHaveBeenCalledExactlyOnceWith('test', 'b')
  fireEvent.click(
    screen.getByRole('button', {
      name: `Verify · ${messages.detail.collapseAll}`,
    }),
  )
  expect(screen.queryByText('Unit')).toBeNull()
  expect(screen.queryByText('Browser')).toBeNull()
})

it('uses steady service indicators for running and ready nodes and their branches', () => {
  const steps = ['running', 'pass'].map((status, i) => ({
    id: String(i),
    title: 'Server',
    stage: 'dev',
    kind: 'service' as const,
    status: status as 'running' | 'pass',
    artifacts: [],
  }))
  const graph = (status: 'running' | 'pass') => (
    <NextIntlClientProvider locale='en' messages={messages}>
      <PipelineGraph
        stages={[
          {
            key: 'dev',
            label: 'Dev',
            status,
            kind: 'service',
            stepIds: ['0', '1'],
            tools: ['otty'],
            durationMs: null,
            passedCount: 2,
            totalCount: 2,
          },
        ]}
        steps={steps}
        activeStageKey={null}
        onSelectStage={vi.fn()}
      />
    </NextIntlClientProvider>
  )
  const { container, rerender } = render(graph('running'))
  expect(container.querySelectorAll('[data-service]')).toHaveLength(3)
  expect(
    container.querySelector(
      '.animate-spin,.graph-flow,[data-status="running"]',
    ),
  ).toBeNull()
  expect(container.textContent).toContain('Running')
  rerender(graph('pass'))
  expect(container.textContent).toContain('Ready')
  expect(container.querySelector('.animate-spin')).toBeNull()
})

it('keeps all nine stages in order and reports completed services in the collapsible overview', () => {
  const select = vi.fn()
  const stages = Array.from(
    { length: 9 },
    (_, i): PipelineStageNode => ({
      key: String(i),
      label: `Stage ${i + 1}`,
      stepIds: [],
      status: i === 0 ? 'pass' : i === 1 ? 'running' : 'pending',
      kind: i === 1 ? 'service' : 'task',
      tools: ['otty'],
      durationMs: null,
      passedCount: i < 2 ? 1 : 0,
      totalCount: 1,
    }),
  )
  const { container, getByRole } = render(
    <NextIntlClientProvider locale='en' messages={messages}>
      <PipelineGraph
        stages={stages}
        steps={[]}
        activeStageKey='1'
        onSelectStage={select}
      />
    </NextIntlClientProvider>,
  )
  const progress = getByRole('progressbar')
  expect(progress.getAttribute('aria-valuenow')).toBe('2')
  expect(progress.getAttribute('aria-valuemax')).toBe('9')
  const toggle = getByRole('button', { name: messages.detail.toggleStages })
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  const nodes = container.querySelectorAll('ol > li [aria-pressed]')
  expect(nodes).toHaveLength(9)
  expect(nodes[1].getAttribute('aria-pressed')).toBe('true')
  expect(nodes[8].textContent).toContain('Stage 9')
  fireEvent.click(nodes[8])
  expect(select).toHaveBeenCalledExactlyOnceWith('8')
})
