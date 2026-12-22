'use client'

import { CheckSquare2, Square } from 'lucide-react'
import { parseInlineMarkdown, parseMarkdown } from '@/shared/lib/markdown'

function InlineText({ text }: { text: string }) {
  const tokens = parseInlineMarkdown(text)
  let offset = 0
  return (
    <>
      {tokens.map((token) => {
        const key = `${token.type}-${offset}-${token.text.length}`
        offset += token.text.length + 1
        if (token.type === 'code') {
          return (
            <code
              key={key}
              className='bg-muted text-foreground rounded px-1.5 py-0.5 font-mono text-[0.85em]'
            >
              {token.text}
            </code>
          )
        }
        if (token.type === 'bold') {
          return (
            <strong key={key} className='text-foreground font-semibold'>
              {token.text}
            </strong>
          )
        }
        if (token.type === 'italic') {
          return <em key={key}>{token.text}</em>
        }
        if (token.type === 'link') {
          return (
            <a
              key={key}
              href={token.href}
              target='_blank'
              rel='noreferrer noopener'
              className='text-sky-600 underline underline-offset-2 hover:text-sky-500 dark:text-sky-400'
            >
              {token.text}
            </a>
          )
        }
        return <span key={key}>{token.text}</span>
      })}
    </>
  )
}

export function MarkdownView({ content }: { content: string }) {
  const blocks = parseMarkdown(content)
  let blockCursor = 0

  return (
    <div className='text-foreground/90 space-y-3 text-sm leading-relaxed'>
      {blocks.map((block) => {
        blockCursor += 1
        const key = `${block.type}-${blockCursor}`
        switch (block.type) {
          case 'heading': {
            if (block.level === 1) {
              return (
                <h1
                  key={key}
                  className='border-border text-foreground border-b pb-1.5 text-lg font-semibold'
                >
                  <InlineText text={block.text} />
                </h1>
              )
            }
            if (block.level === 2) {
              return (
                <h2
                  key={key}
                  className='text-foreground pt-2 text-base font-semibold'
                >
                  <InlineText text={block.text} />
                </h2>
              )
            }
            if (block.level === 3) {
              return (
                <h3
                  key={key}
                  className='text-foreground pt-1 text-sm font-semibold'
                >
                  <InlineText text={block.text} />
                </h3>
              )
            }
            return (
              <h4
                key={key}
                className='text-muted-foreground text-xs font-medium tracking-wider uppercase'
              >
                <InlineText text={block.text} />
              </h4>
            )
          }
          case 'paragraph':
            return (
              <p key={key} className='text-foreground/85'>
                <InlineText text={block.text} />
              </p>
            )
          case 'blockquote': {
            let lineCursor = 0
            return (
              <blockquote
                key={key}
                className='border-border bg-muted/40 text-muted-foreground border-l-2 py-1.5 pr-3 pl-3 text-xs'
              >
                {block.lines.map((line) => {
                  lineCursor += 1
                  return (
                    <p key={`${key}-q-${lineCursor}`}>
                      <InlineText text={line} />
                    </p>
                  )
                })}
              </blockquote>
            )
          }
          case 'hr':
            return <hr key={key} className='border-border' />
          case 'code':
            return (
              <div
                key={key}
                className='border-border overflow-x-auto rounded-md border bg-zinc-950 p-3 text-zinc-100'
              >
                {block.lang ? (
                  <div className='mb-1.5 font-mono text-[10px] tracking-wider text-zinc-400 uppercase'>
                    {block.lang}
                  </div>
                ) : null}
                <pre className='font-mono text-xs leading-5'>
                  <code>{block.content}</code>
                </pre>
              </div>
            )
          case 'list': {
            let itemCursor = 0
            if (block.ordered) {
              return (
                <ol key={key} className='list-decimal space-y-1 pl-5'>
                  {block.items.map((item) => {
                    itemCursor += 1
                    return (
                      <li key={`${key}-ol-${itemCursor}`}>
                        <InlineText text={item.text} />
                      </li>
                    )
                  })}
                </ol>
              )
            }
            return (
              <ul key={key} className='space-y-1.5'>
                {block.items.map((item) => {
                  itemCursor += 1
                  return (
                    <li
                      key={`${key}-ul-${itemCursor}`}
                      className='flex items-start gap-2'
                    >
                      {item.checked !== undefined ? (
                        item.checked ? (
                          <CheckSquare2 className='mt-0.5 size-4 shrink-0 text-emerald-500' />
                        ) : (
                          <Square className='text-muted-foreground mt-0.5 size-4 shrink-0' />
                        )
                      ) : (
                        <span className='bg-muted-foreground/60 mt-2 size-1.5 shrink-0 rounded-full' />
                      )}
                      <span
                        className={
                          item.checked ? 'text-muted-foreground' : undefined
                        }
                      >
                        <InlineText text={item.text} />
                      </span>
                    </li>
                  )
                })}
              </ul>
            )
          }
          case 'table': {
            let hCursor = 0
            let rCursor = 0
            return (
              <div
                key={key}
                className='border-border overflow-x-auto rounded-md border'
              >
                <table className='w-full border-collapse text-left text-xs'>
                  <thead className='bg-muted/60'>
                    <tr>
                      {block.headers.map((header) => {
                        hCursor += 1
                        return (
                          <th
                            key={`${key}-th-${hCursor}`}
                            className='border-border border-b px-3 py-1.5 font-medium'
                          >
                            <InlineText text={header} />
                          </th>
                        )
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row) => {
                      rCursor += 1
                      let cCursor = 0
                      return (
                        <tr
                          key={`${key}-tr-${rCursor}`}
                          className='border-border/60 border-b last:border-b-0'
                        >
                          {row.map((cell) => {
                            cCursor += 1
                            return (
                              <td
                                key={`${key}-td-${rCursor}-${cCursor}`}
                                className='px-3 py-1.5'
                              >
                                <InlineText text={cell} />
                              </td>
                            )
                          })}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )
          }
          default:
            return null
        }
      })}
    </div>
  )
}
