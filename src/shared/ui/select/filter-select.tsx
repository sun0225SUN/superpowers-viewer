'use client'
import { cn } from '@/shared/lib/cn'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './select'

export function FilterSelect<T extends string>({
  label,
  value,
  items,
  onChange,
  className,
}: {
  label: string
  value: T
  items: { value: T; label: string }[]
  onChange: (value: T) => void
  className?: string
}) {
  return (
    <Select
      items={items}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onChange(next)
      }}
    >
      <SelectTrigger
        aria-label={label}
        className={cn('w-full min-w-0 text-xs', className)}
      >
        <SelectValue className='min-w-0'>
          {() => (
            <span className='truncate'>
              {items.find((item) => item.value === value)?.label ?? label}
            </span>
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent
        align='start'
        alignItemWithTrigger={false}
        className='w-max max-w-[min(24rem,calc(100vw-2rem))] min-w-[max(9rem,var(--anchor-width))]'
      >
        <SelectGroup>
          {items.map((item) => (
            <SelectItem
              key={item.value}
              value={item.value}
              className='py-1.5 text-xs'
            >
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
