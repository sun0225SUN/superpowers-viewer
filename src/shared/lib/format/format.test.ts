import { describe, expect, it } from 'vitest'
import { computeDurationMs, formatDuration, formatRelativeTime } from './index'

describe('format helpers', () => {
  it('formats durations concisely', () => {
    expect(formatDuration(null)).toBe('—')
    expect(formatDuration(450)).toBe('450ms')
    expect(formatDuration(5200)).toBe('5s')
    expect(formatDuration(125_000)).toBe('2m 5s')
    expect(formatDuration(3_725_000)).toBe('1h 2m 5s')
  })

  it('formats relative time in zh and en', () => {
    const now = Date.parse('2026-12-22T12:00:00Z')
    expect(formatRelativeTime('2026-12-22T11:55:00Z', 'zh', now)).toBe(
      '5 分钟前',
    )
    expect(formatRelativeTime('2026-12-22T11:55:00Z', 'en', now)).toBe('5m ago')
    expect(formatRelativeTime('2026-12-20T12:00:00Z', 'zh', now)).toBe('2 天前')
  })

  it('computes duration from explicit ms or timestamps', () => {
    expect(computeDurationMs(null, null, 320)).toBe(320)
    expect(
      computeDurationMs('2026-12-22T10:00:00Z', '2026-12-22T10:01:30Z'),
    ).toBe(90_000)
  })
})
