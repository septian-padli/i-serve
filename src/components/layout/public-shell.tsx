import * as React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Button } from '@/components/ui/button';
import { Container } from './container';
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
      <header className="sticky top-0 z-30 border-b border-line bg-background/88 shadow-[var(--shadow-header)] backdrop-blur-md backdrop-saturate-150">
        <Container className="flex flex-wrap items-center justify-between gap-3 py-2.5">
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
        </Container>
      </header>

      <Container
        as="main"
        id="main-content"
        tabIndex={-1}
        className="flex-1 space-y-6 py-8 outline-none sm:py-12"
      >
        {banner}
        {children}
      </Container>

      <footer className="border-t border-border bg-card">
        <Container className="flex flex-col gap-3 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
            <p className="font-medium text-foreground">
              {copy.brand.codename} ({copy.brand.moduleName})
            </p>
            <p>{footerNote ?? copy.brand.academicNote}</p>
          </div>
          <nav
            aria-label={copy.legal.navLabel}
            className="flex flex-wrap items-center gap-x-4 gap-y-1"
          >
            <Link
              href={`/privacy?locale=${locale}`}
              className="inline-flex min-h-9 items-center text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {copy.legal.privacyPolicy}
            </Link>
            <Link
              href={`/terms?locale=${locale}`}
              className="inline-flex min-h-9 items-center text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {copy.legal.termsOfService}
            </Link>
          </nav>
        </Container>
      </footer>
    </div>
  );
}
