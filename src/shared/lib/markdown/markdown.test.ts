import { describe, expect, it } from 'vitest'
import { parseInlineMarkdown, parseMarkdown } from './index'

describe('safe markdown parser', () => {
  it('parses headings, task checkboxes, code blocks, and tables', () => {
    const md = [
      '# Plan Title',
      '',
      '- [x] Done task',
      '- [ ] Pending task',
      '',
      '| Stage | Status |',
      '| --- | --- |',
      '| Verify | Pass |',
      '',
      '```ts',
      'const x = 1',
      '```',
    ].join('\n')

    const blocks = parseMarkdown(md)
    expect(blocks[0]).toEqual({ type: 'heading', level: 1, text: 'Plan Title' })
    expect(blocks[1]).toEqual({
      type: 'list',
      ordered: false,
      items: [
        { checked: true, text: 'Done task' },
        { checked: false, text: 'Pending task' },
      ],
    })
    expect(blocks[2]).toEqual({
      type: 'table',
      headers: ['Stage', 'Status'],
      rows: [['Verify', 'Pass']],
    })
    expect(blocks[3]).toEqual({
      type: 'code',
      lang: 'ts',
      content: 'const x = 1',
    })
  })

  it('rejects javascript: links safely', () => {
    const tokens = parseInlineMarkdown(
      '[click](javascript:alert(1)) and [ok](https://example.com)',
    )
    expect(tokens).toEqual([
      { type: 'text', text: 'click' },
      { type: 'text', text: ' and ' },
      { type: 'link', text: 'ok', href: 'https://example.com' },
    ])
  })
})
