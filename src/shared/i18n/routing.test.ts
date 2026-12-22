import { describe, expect, it } from 'vitest'
import { routing } from './routing'

describe('routing', () => {
  it('defaults to zh and supports en', () => {
    expect(routing.defaultLocale).toBe('zh')
    expect(routing.locales).toEqual(['zh', 'en'])
    expect(routing.localePrefix).toBe('as-needed')
  })
})
