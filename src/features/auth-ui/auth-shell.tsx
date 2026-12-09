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
  /** Optional compact label shown above the page content (e.g. current flow). */
  eyebrow?: string;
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
  eyebrow,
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
        'flex min-h-dvh flex-col bg-background text-foreground',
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
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none sm:px-6 sm:py-12 lg:py-16"
      >
        <div className="grid gap-8 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] lg:items-start lg:gap-14">
          <div className="order-1 min-w-0 space-y-4">
            {eyebrow ? (
              <p className="text-xs font-semibold tracking-wide text-secondary uppercase">
                {eyebrow}
              </p>
            ) : null}
            {children}
          </div>
          <div className="order-2 min-w-0">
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
      className="rounded-lg border border-border bg-card p-5 sm:p-6"
    >
      <h2
        id="auth-context-title"
        className="flex items-center gap-2 text-lg font-semibold tracking-tight text-foreground"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-secondary-subtle text-secondary">
          <ShieldCheck className="size-4" aria-hidden="true" />
        </span>
        <span>{copy.shell.asideTitle}</span>
      </h2>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        {copy.shell.asideDescription}
      </p>
      <ul className="mt-5 space-y-3">
        {copy.shell.asidePoints.map((point, index) => {
          const Icon = CONTEXT_ICONS[index % CONTEXT_ICONS.length];
          return (
            <li key={point} className="flex items-start gap-3 text-sm">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary-subtle text-primary">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <span className="pt-1 leading-relaxed text-foreground">
                {point}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-5 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">
        {copy.shell.asideFoundationNote}
      </p>
    </aside>
  );
}
