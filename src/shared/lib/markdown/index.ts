export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'code'; lang: string; content: string }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'hr' }
  | {
      type: 'list'
      ordered: boolean
      items: { text: string; checked?: boolean }[]
    }
  | { type: 'table'; headers: string[]; rows: string[][] }

export type InlineToken =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string }
  | { type: 'link'; text: string; href: string }

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim())
}

function isTableDivider(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed.includes('-')) return false
  return /^\|?[\s:|-]+\|?$/.test(trimmed)
}

export function parseMarkdown(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const blocks: MarkdownBlock[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i] ?? ''
    const trimmed = line.trim()

    if (trimmed === '') {
      i++
      continue
    }

    // Fenced code block
    const fenceMatch = /^(`{3,}|~{3,})([a-zA-Z0-9_-]*)/.exec(trimmed)
    if (fenceMatch) {
      const fence = fenceMatch[1] ?? '```'
      const lang = fenceMatch[2] ?? ''
      const codeLines: string[] = []
      i++
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith(fence)) {
        codeLines.push(lines[i] ?? '')
        i++
      }
      i++
      blocks.push({ type: 'code', lang, content: codeLines.join('\n') })
      continue
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' })
      i++
      continue
    }

    // Heading
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed)
    if (headingMatch) {
      const level = Math.min(4, (headingMatch[1] ?? '#').length) as
        | 1
        | 2
        | 3
        | 4
      blocks.push({
        type: 'heading',
        level,
        text: (headingMatch[2] ?? '').trim(),
      })
      i++
      continue
    }

    // Table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableDivider(lines[i + 1] ?? '')
    ) {
      const headers = splitTableRow(trimmed)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && (lines[i] ?? '').trim().includes('|')) {
        rows.push(splitTableRow(lines[i] ?? ''))
        i++
      }
      blocks.push({ type: 'table', headers, rows })
      continue
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('>')) {
        quoteLines.push((lines[i] ?? '').trim().replace(/^>\s?/, ''))
        i++
      }
      blocks.push({ type: 'blockquote', lines: quoteLines })
      continue
    }

    // Unordered or task list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: { text: string; checked?: boolean }[] = []
      while (i < lines.length && /^[-*+]\s+/.test((lines[i] ?? '').trim())) {
        const rawItem = (lines[i] ?? '').trim().replace(/^[-*+]\s+/, '')
        const taskMatch = /^\[([ xX])\]\s*(.*)$/.exec(rawItem)
        if (taskMatch) {
          items.push({
            checked: taskMatch[1]?.toLowerCase() === 'x',
            text: taskMatch[2] ?? '',
          })
        } else {
          items.push({ text: rawItem })
        }
        i++
      }
      blocks.push({ type: 'list', ordered: false, items })
      continue
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: { text: string; checked?: boolean }[] = []
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? '').trim())) {
        items.push({ text: (lines[i] ?? '').trim().replace(/^\d+\.\s+/, '') })
        i++
      }
      blocks.push({ type: 'list', ordered: true, items })
      continue
    }

    // Paragraph
    const paraLines: string[] = []
    while (
      i < lines.length &&
      (lines[i] ?? '').trim() !== '' &&
      !/^(#{1,4}\s|`{3,}|~{3,}|>|[-*+]\s|\d+\.\s|(-{3,}|\*{3,}|_{3,})$)/.test(
        (lines[i] ?? '').trim(),
      )
    ) {
      paraLines.push((lines[i] ?? '').trim())
      i++
    }
    blocks.push({ type: 'paragraph', text: paraLines.join(' ') })
  }

  return blocks
}

const INLINE_REGEX =
  /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\((?:[^()]+|\([^()]*\))+\))/g

export function parseInlineMarkdown(text: string): InlineToken[] {
  const tokens: InlineToken[] = []
  let lastIndex = 0
  INLINE_REGEX.lastIndex = 0

  for (
    let match = INLINE_REGEX.exec(text);
    match !== null;
    match = INLINE_REGEX.exec(text)
  ) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', text: text.slice(lastIndex, match.index) })
    }
    const token = match[0]
    if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push({ type: 'code', text: token.slice(1, -1) })
    } else if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push({ type: 'bold', text: token.slice(2, -2) })
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push({ type: 'italic', text: token.slice(1, -1) })
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\((.+)\)$/.exec(token)
      if (linkMatch) {
        const href = linkMatch[2] ?? ''
        const safeHref = /^(https?:\/\/|mailto:|\/|#)/i.test(href) ? href : ''
        if (safeHref) {
          tokens.push({
            type: 'link',
            text: linkMatch[1] ?? '',
            href: safeHref,
          })
        } else {
          tokens.push({ type: 'text', text: linkMatch[1] ?? token })
        }
      }
    }
    lastIndex = match.index + token.length
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', text: text.slice(lastIndex) })
  }

  return tokens
}
