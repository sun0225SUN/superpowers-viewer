'use client'

import { Globe } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { routing } from '@/shared/i18n'
import { Button } from '@/shared/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu'
import { useLanguageToggle } from '../model/use-language-toggle'

interface LanguageToggleProps {
  className?: string
}

export function LanguageToggle({ className }: LanguageToggleProps) {
  const t = useTranslations('language')
  const { locale: currentLocale, onSelectChange } = useLanguageToggle()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant='ghost' size='icon' className={className} />}
        aria-label={t('language')}
      >
        <Globe />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        <DropdownMenuRadioGroup
          value={currentLocale}
          onValueChange={(value) => {
            const locale = routing.locales.find((item) => item === value)
            if (locale) onSelectChange(locale)
          }}
        >
          {routing.locales.map((locale) => (
            <DropdownMenuRadioItem key={locale} value={locale}>
              {t(locale)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
