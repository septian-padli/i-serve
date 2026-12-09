'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { BrandMark } from '@/components/layout/brand-mark';
import { LanguageSwitcher } from '@/components/layout/language-switcher';
import { SkipLink } from '@/components/layout/skip-link';
import { getAuthCopy } from './auth-copy';

export interface AuthShellProps {
  locale?: UiLocale;
  onLocaleChange?: (nextLocale: UiLocale) => void;
  localeHrefBuilder?: (nextLocale: UiLocale) => string;
  homeHref?: string;
  className?: string;
  children: React.ReactNode;
}

export function AuthShell({
  locale = 'en',
  onLocaleChange,
  localeHrefBuilder,
  homeHref = '/',
  className,
  children,
}: AuthShellProps) {
  const uiCopy = getUiCopy(locale);
  const authCopy = getAuthCopy(locale);

  return (
    <div
      className={cn(
        'flex min-h-dvh flex-col bg-background text-foreground',
        className,
      )}
    >
      <SkipLink label={uiCopy.actions.skipToContent} />
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <BrandMark
            href={homeHref}
            codename={uiCopy.brand.codename}
            subtitle={uiCopy.brand.moduleName}
          />
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <LanguageSwitcher
              locale={locale}
              onLocaleChange={onLocaleChange}
              localeHrefBuilder={localeHrefBuilder}
            />
            <Link
              href={homeHref}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>{authCopy.shell.backToLanding}</span>
            </Link>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8 outline-none sm:px-6 sm:py-12"
      >
        {children}
      </main>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-5xl flex-col gap-1 px-4 py-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="font-medium text-foreground">
            {uiCopy.brand.codename} ({uiCopy.brand.moduleName})
          </p>
          <p>{authCopy.shell.footerNote}</p>
        </div>
      </footer>
    </div>
  );
}
