'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Languages, ShieldCheck } from 'lucide-react';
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
  /** Replaces the default account-context panel beside the form. */
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export function AuthShell({
  locale = 'en',
  onLocaleChange,
  localeHrefBuilder,
  homeHref = '/',
  aside,
  className,
  children,
}: AuthShellProps) {
  const uiCopy = getUiCopy(locale);
  const authCopy = getAuthCopy(locale);

  return (
    <div
      lang={locale}
      className={cn(
        'application-surface flex min-h-dvh flex-col bg-background text-foreground',
        className,
      )}
    >
      <SkipLink label={uiCopy.actions.skipToContent} />
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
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
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none sm:px-6 sm:py-12 lg:py-16"
      >
        <div className="grid gap-6 lg:grid-cols-[minmax(0,27rem)_minmax(0,1fr)] lg:items-stretch lg:gap-12">
          <div className="min-w-0">{children}</div>
          <div className="min-w-0">
            {aside ?? <AuthContextPanel locale={locale} />}
          </div>
        </div>
      </main>
      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="font-medium text-foreground">
            {uiCopy.brand.codename} ({uiCopy.brand.moduleName})
          </p>
          <p>{authCopy.shell.footerNote}</p>
        </div>
      </footer>
    </div>
  );
}

const CONTEXT_ICONS = [ShieldCheck, Languages, CheckCircle2] as const;

function AuthContextPanel({ locale }: { locale: UiLocale }) {
  const copy = getAuthCopy(locale);

  return (
    <aside
      aria-labelledby="auth-context-title"
      className="flex h-full flex-col rounded-3xl border border-secondary/20 bg-secondary-subtle/55 p-6 sm:p-8"
    >
      <div className="flex items-start gap-4">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-subtle text-primary">
          <ShieldCheck className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2
            id="auth-context-title"
            className="text-xl font-bold tracking-tight text-foreground sm:text-2xl"
          >
            {copy.shell.asideTitle}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {copy.shell.asideDescription}
          </p>
        </div>
      </div>
      <ul className="mt-6 flex flex-1 flex-col divide-y divide-secondary/15 border-y border-secondary/15">
        {copy.shell.asidePoints.map((point, index) => {
          const Icon = CONTEXT_ICONS[index % CONTEXT_ICONS.length];
          return (
            <li
              key={point}
              className="flex items-start gap-3 py-3.5 first:pt-4 last:pb-4"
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
    </aside>
  );
}
