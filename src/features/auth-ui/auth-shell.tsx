'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Languages, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { Container } from '@/components/layout/container';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { BrandMark } from '@/components/layout/brand-mark';
import { LanguageSwitcher } from '@/components/layout/language-switcher';
import { SkipLink } from '@/components/layout/skip-link';
import { Button } from '@/components/ui/button';
import { Heading, Text } from '@/components/ui/typography';
import { getAuthCopy } from './auth-copy';

export interface AuthShellProps {
  locale?: UiLocale;
  onLocaleChange?: (nextLocale: UiLocale) => void;
  localeHrefBuilder?: (nextLocale: UiLocale) => string;
  homeHref?: string;
  illustration?: AuthIllustrationVariant;
  /** Replaces the default account-context panel beside the form. */
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export type AuthIllustrationVariant = 'auth' | 'registration';

const AUTH_ILLUSTRATIONS: Record<
  AuthIllustrationVariant,
  { src: string; width: number; height: number }
> = {
  auth: {
    src: '/assets/images/auth-illustration.webp',
    width: 713,
    height: 534,
  },
  registration: {
    src: '/assets/images/registration-illustration.webp',
    width: 720,
    height: 540,
  },
};

export function AuthShell({
  locale = 'en',
  onLocaleChange,
  localeHrefBuilder,
  homeHref = '/',
  illustration = 'auth',
  aside,
  className,
  children,
}: AuthShellProps) {
  const uiCopy = getUiCopy(locale);
  const authCopy = getAuthCopy(locale);
  const handleLocaleChange = React.useMemo(() => {
    if (onLocaleChange) {
      return onLocaleChange;
    }
    if (localeHrefBuilder) {
      return (nextLocale: UiLocale) => {
        window.location.assign(localeHrefBuilder(nextLocale));
      };
    }
    return undefined;
  }, [localeHrefBuilder, onLocaleChange]);

  return (
    <div
      lang={locale}
      className={cn(
        'application-surface flex min-h-dvh flex-col bg-background text-foreground',
        className,
      )}
    >
      <SkipLink label={uiCopy.actions.skipToContent} />
      <header className="sticky top-0 z-40 border-b border-[color-mix(in_srgb,var(--ink)_10%,transparent)] bg-[color-mix(in_srgb,var(--paper)_88%,transparent)] backdrop-blur-[14px] backdrop-saturate-[1.15]">
        <Container
          size="wide"
          className="flex min-h-[4.25rem] flex-wrap items-center justify-between gap-3 py-2"
        >
          <BrandMark
            href={homeHref}
            codename={uiCopy.brand.codename}
            subtitle={uiCopy.brand.moduleName}
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <LanguageSwitcher
              variant="dropdown"
              locale={locale}
              onLocaleChange={handleLocaleChange}
            />
            <Button asChild variant="outline" size="sm">
              <Link href={homeHref}>
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>{authCopy.shell.backToLanding}</span>
              </Link>
            </Button>
          </div>
        </Container>
      </header>
      <Container
        as="main"
        id="main-content"
        tabIndex={-1}
        size="wide"
        className="flex flex-1 items-center py-8 outline-none sm:py-12 lg:py-16"
      >
        <div className="grid w-full gap-6 lg:grid-cols-[minmax(0,30rem)_minmax(0,1fr)] lg:items-center lg:gap-12 xl:gap-16">
          <div className="min-w-0">{children}</div>
          <div className="min-w-0">
            {aside ?? (
              <AuthContextPanel locale={locale} illustration={illustration} />
            )}
          </div>
        </div>
      </Container>
      <footer className="border-t border-border bg-card">
        <Container className="flex flex-col gap-1 py-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p className="font-medium text-foreground">
            {uiCopy.brand.codename} ({uiCopy.brand.moduleName})
          </p>
          <p>{authCopy.shell.footerNote}</p>
        </Container>
      </footer>
    </div>
  );
}

const CONTEXT_ICONS = [ShieldCheck, Languages, CheckCircle2] as const;

function AuthContextPanel({
  locale,
  illustration,
}: {
  locale: UiLocale;
  illustration: AuthIllustrationVariant;
}) {
  const copy = getAuthCopy(locale);
  const art = AUTH_ILLUSTRATIONS[illustration];

  return (
    <aside
      aria-labelledby="auth-context-title"
      className="relative flex h-full flex-col overflow-hidden rounded-[var(--radius-panel)] border border-border bg-muted"
    >
      <div className="relative px-5 pt-5 sm:px-9 sm:pt-8">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 -top-16 size-48 rounded-full bg-[var(--brand-fuchsia-wash)]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -left-16 bottom-1 size-40 rounded-full bg-[var(--brand-cobalt-wash)]"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={art.src}
          alt=""
          aria-hidden="true"
          width={art.width}
          height={art.height}
          decoding="async"
          className="relative mx-auto h-auto w-full max-w-[15rem] sm:max-w-[34rem]"
        />
      </div>

      <div className="flex flex-1 flex-col px-5 pb-5 pt-3 sm:px-9 sm:pb-8 sm:pt-6">
        <div className="flex items-start gap-3.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-card text-primary">
            <ShieldCheck className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <Heading
              id="auth-context-title"
              as="h2"
              role="section"
              className="text-balance font-display text-[1.3rem] leading-[1.12] sm:text-[1.6rem]"
            >
              {copy.shell.asideTitle}
            </Heading>
            <Text role="supporting" className="mt-2 text-pretty">
              {copy.shell.asideDescription}
            </Text>
          </div>
        </div>

        <ul className="mt-4 flex flex-col divide-y divide-border border-y border-border sm:mt-5">
          {copy.shell.asidePoints.map((point, index) => {
            const Icon = CONTEXT_ICONS[index % CONTEXT_ICONS.length];
            return (
              <li
                key={point}
                className="flex items-start gap-3 py-3 first:pt-3.5 last:pb-3.5 sm:py-3.5 sm:first:pt-4 sm:last:pb-4"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-card text-secondary">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <span className="pt-1 text-sm leading-relaxed text-foreground">
                  {point}
                </span>
              </li>
            );
          })}
        </ul>

        <p className="mt-auto pt-5 text-xs leading-relaxed text-muted-foreground">
          {copy.shell.asideFoundationNote}
        </p>
      </div>
    </aside>
  );
}
