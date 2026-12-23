'use client'

import { Languages, SunMoon, Workflow } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useTheme } from 'next-themes'
import { startTransition, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { usePathname, useRouter } from '@/shared/i18n/navigation'
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@/shared/ui/command'

const pages = [{ href: '/', label: 'home' }] as const

export function CommandMenu() {
  const [open, setOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const locale = useLocale()
  const pathname = usePathname()
  const router = useRouter()
  const { resolvedTheme, setTheme } = useTheme()
  const t = useTranslations('commandMenu')
  const language = useTranslations('language')
  const nextLocale = locale === 'zh' ? 'en' : 'zh'

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen((current) => !current)
      }
      if (event.key === 'Escape') setOpen(false)
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  const close = () => setOpen(false)

  const goTo = (href: (typeof pages)[number]['href']) => {
    router.push(href)
    close()
  }

  const toggleTheme = () => {
    const next = resolvedTheme === 'light' ? 'dark' : 'light'
    if (
      !document.startViewTransition ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setTheme(next)
      return
    }
    document.startViewTransition(() => {
      flushSync(() => setTheme(next))
    })
  }

  const switchLanguage = () => {
    startTransition(() => {
      router.replace(pathname, { locale: nextLocale })
    })
    close()
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title={t('hint')}
      description={t('placeholder')}
    >
      <Command label={t('placeholder')}>
        <CommandInput placeholder={t('placeholder')} ref={inputRef} />
        <CommandList>
          <CommandEmpty>{t('empty')}</CommandEmpty>
          <CommandGroup heading={t('suggestions')}>
            <CommandItem onSelect={toggleTheme}>
              <SunMoon />
              {resolvedTheme === 'dark' ? t('toggleLight') : t('toggleDark')}
              <CommandShortcut>{t('command')}</CommandShortcut>
            </CommandItem>
            <CommandItem onSelect={switchLanguage}>
              <Languages />
              {t('switchTo', { language: language(nextLocale) })}
              <CommandShortcut>{t('command')}</CommandShortcut>
            </CommandItem>
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading={t('pages')}>
            {pages.map((page) => (
              <CommandItem key={page.href} onSelect={() => goTo(page.href)}>
                <Workflow />
                {t(page.label)}
                <CommandShortcut>{t('page')}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
