import { describe, expect, it } from 'vitest'
import { parseAnsiLine, stripAnsi } from './index'

describe('ansi parser', () => {
  it('parses colored SGR sequences into safe segments', () => {
    const line = '\x1b[32mPASS\x1b[0m \x1b[1;34msrc/app.test.ts\x1b[0m (12ms)'
    const segments = parseAnsiLine(line)

    expect(segments).toEqual([
      { text: 'PASS', fg: 'text-emerald-400' },
      { text: ' ' },
      { text: 'src/app.test.ts', fg: 'text-sky-400', bold: true },
      { text: ' (12ms)' },
    ])
  })

  it('strips OSC and non-SGR CSI control codes', () => {
    const raw = '\x1b]0;window title\x07\x1b[2K\x1b[31mError\x1b[0m'
    expect(stripAnsi(raw)).toBe('Error')
    expect(parseAnsiLine(raw)).toEqual([{ text: 'Error', fg: 'text-red-400' }])
  })
})
