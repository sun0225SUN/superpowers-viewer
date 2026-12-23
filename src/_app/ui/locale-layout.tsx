import { Geist, Geist_Mono } from 'next/font/google'
import { NextIntlClientProvider } from 'next-intl'
import { getLocale } from 'next-intl/server'
import type { ReactNode } from 'react'
import { CommandMenu } from '@/features/command-menu'
import { cn } from '@/shared/lib/cn'
import { TooltipProvider } from '@/shared/ui/tooltip'
import { UmamiAnalytics } from '../analytics/umami'
import { ThemeProvider } from '../providers/theme-provider'
import '../styles/globals.css'

const geist = Geist({ subsets: ['latin'], variable: '--font-sans' })
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-mono' })

export async function LocaleLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale()

  return (
    <html
      lang={locale}
      className={cn(
        'h-full antialiased',
        'font-sans',
        geist.variable,
        geistMono.variable,
      )}
      suppressHydrationWarning
    >
      <body className='bg-background text-foreground flex min-h-full flex-col'>
        <NextIntlClientProvider>
          <ThemeProvider>
            <TooltipProvider delay={350}>
              {children}
              <CommandMenu />
            </TooltipProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
        <UmamiAnalytics />
      </body>
    </html>
  )
}
