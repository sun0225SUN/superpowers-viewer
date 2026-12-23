'use client'

import { Check, Copy } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/shared/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui/tooltip'

export function CopyButton({
  label,
  getText,
}: {
  label: string
  getText: (() => string) | null
}) {
  const step = useTranslations('step')
  const [hover, setHover] = useState(false)
  const [notice, setNotice] = useState<'copied' | 'copyFailed' | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  async function copy() {
    if (!getText) return
    try {
      await navigator.clipboard.writeText(getText())
      setNotice('copied')
    } catch {
      setNotice('copyFailed')
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setNotice(null), 1500)
  }
  return (
    <Tooltip
      open={hover || !!notice}
      onOpenChange={(open, details) => {
        setHover(open)
        if (details.reason === 'escape-key') setNotice(null)
      }}
    >
      <TooltipTrigger
        render={
          <Button
            size='icon-sm'
            variant='ghost'
            disabled={!getText}
            aria-label={label}
            onClick={copy}
          />
        }
      >
        {notice === 'copied' ? <Check className='copy-confirm' /> : <Copy />}
      </TooltipTrigger>
      <TooltipContent>
        {notice ? (
          <span role='status' className='copy-notice'>
            {notice === 'copied' && <Check size={12} />}
            {step(notice)}
          </span>
        ) : (
          label
        )}
      </TooltipContent>
    </Tooltip>
  )
}
