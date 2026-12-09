import * as React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Button } from '@/components/ui/button';
import { BrandMark } from './brand-mark';
import { LanguageSwitcher } from './language-switcher';
import { SkipLink } from './skip-link';

export interface PublicShellProps {
  locale: UiLocale;
  onLocaleChange?: (nextLocale: UiLocale) => void;
  localeHrefBuilder?: (nextLocale: UiLocale) => string;
  loginHref?: string;
  registerHref?: string;
  headerActions?: React.ReactNode;
  banner?: React.ReactNode;
  footerNote?: string;
  className?: string;
  children: React.ReactNode;
}

export function PublicShell({
  locale,
  onLocaleChange,
  localeHrefBuilder,
  loginHref,
  registerHref,
  headerActions,
  banner,
  footerNote,
  className,
  children,
}: PublicShellProps) {
  const copy = getUiCopy(locale);

  return (
    <div
      lang={locale}
      className={cn(
        'flex min-h-dvh flex-col bg-background text-foreground',
        className,
      )}
    >
      <SkipLink label={copy.actions.skipToContent} />
      <header className="sticky top-0 z-30 border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <BrandMark
            href="/"
            codename={copy.brand.codename}
            subtitle={copy.brand.moduleName}
          />
          <nav
            aria-label={copy.landmarks.primaryNav}
            className="flex flex-wrap items-center gap-2 sm:gap-3"
          >
            <LanguageSwitcher
              locale={locale}
              onLocaleChange={onLocaleChange}
              localeHrefBuilder={localeHrefBuilder}
            />
            {headerActions ?? (
              <>
                {loginHref ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href={loginHref}>{copy.actions.signIn}</Link>
                  </Button>
                ) : null}
                {registerHref ? (
                  <Button asChild variant="default" size="sm">
                    <Link href={registerHref}>{copy.actions.register}</Link>
                  </Button>
                ) : null}
              </>
            )}
          </nav>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 outline-none sm:px-6 sm:py-12"
      >
        {banner}
        {children}
      </main>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="font-medium text-foreground">
            {copy.brand.codename} ({copy.brand.moduleName})
          </p>
          <p>{footerNote ?? copy.brand.academicNote}</p>
        </div>
      </footer>
    </div>
  );
}
