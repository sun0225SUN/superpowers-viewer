import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { isValidSlug, resolveSafePath } from './path-safety'

describe('path safety', () => {
  it('validates safe project and run slugs', () => {
    expect(isValidSlug('ai-fmv')).toBe(true)
    expect(isValidSlug('2026-12-22_batch.1')).toBe(true)
    expect(isValidSlug('../etc')).toBe(false)
    expect(isValidSlug('a/b')).toBe(false)
    expect(isValidSlug('..')).toBe(false)
    expect(isValidSlug('')).toBe(false)
  })

  it('resolves valid relative paths inside base directory', () => {
    const base = '/tmp/viewer-workspace/projects/demo/runs/r1'
    expect(resolveSafePath(base, 'steps/01-verify.log')).toBe(
      path.resolve(base, 'steps/01-verify.log'),
    )
    expect(resolveSafePath(base, 'artifacts/plan.md')).toBe(
      path.resolve(base, 'artifacts/plan.md'),
    )
  })

  it('blocks traversal, absolute paths, and null bytes', () => {
    const base = '/tmp/viewer-workspace/projects/demo/runs/r1'
    expect(resolveSafePath(base, '../r2/status.json')).toBeNull()
    expect(resolveSafePath(base, 'steps/../../status.json')).toBeNull()
    expect(resolveSafePath(base, '/etc/passwd')).toBeNull()
    expect(resolveSafePath(base, 'steps/01.log\0.txt')).toBeNull()
    expect(resolveSafePath(base, '..\\r2\\status.json')).toBeNull()
  })
})
