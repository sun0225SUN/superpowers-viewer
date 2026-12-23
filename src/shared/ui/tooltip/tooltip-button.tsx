'use client'

import type { ComponentProps } from 'react'
import { Button } from '@/shared/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip'

export function TooltipButton({
  title,
  ...props
}: ComponentProps<typeof Button> & { title: string }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button {...props} />} />
      <TooltipContent className='max-w-72 wrap-anywhere'>
        {title}
      </TooltipContent>
    </Tooltip>
  )
}
