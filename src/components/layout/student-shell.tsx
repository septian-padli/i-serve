'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import { buildStudentNavItems } from '@/lib/ui/navigation';
import type { NavItemConfig, UiIdentity, UiLocale } from '@/lib/ui/types';
import { Button } from '@/components/ui/button';
import { DemoNotice } from '@/components/patterns/demo-notice';
import { ResponsiveNav } from '@/components/patterns/responsive-nav';
import { BrandMark } from './brand-mark';
import { LanguageSwitcher } from './language-switcher';
import { SkipLink } from './skip-link';

export interface StudentShellProps {
  locale: UiLocale;
  onLocaleChange?: (nextLocale: UiLocale) => void;
  localeHrefBuilder?: (nextLocale: UiLocale) => string;
  identity?: UiIdentity | null;
  pageTitle?: string;
  navItems?: readonly NavItemConfig[];
  availableRoutes?: readonly string[];
  showUnavailableNav?: boolean;
  currentPath?: string;
  onSignOut?: () => void;
  signOutLoading?: boolean;
  focused?: boolean;
  focusedExit?: React.ReactNode;
  banner?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export function StudentShell({
  locale,
  onLocaleChange,
  localeHrefBuilder,
  identity,
  pageTitle,
  navItems,
  availableRoutes,
  showUnavailableNav = false,
  currentPath,
  onSignOut,
  signOutLoading = false,
  focused = false,
  focusedExit,
  banner,
  className,
  children,
}: StudentShellProps) {
  const routerPathname = usePathname();
  const pathname = currentPath ?? routerPathname ?? '/app';
  const copy = getUiCopy(locale);
  const identityInitial =
    identity?.displayName.trim().charAt(0).toUpperCase() ?? '';

  const resolvedNavItems = React.useMemo(
    () =>
      navItems ??
      buildStudentNavItems(locale, {
        availableRoutes,
        showUnavailable: showUnavailableNav,
      }),
    [navItems, locale, availableRoutes, showUnavailableNav],
  );

  return (
    <div
      lang={locale}
      className={cn(
        'application-surface flex min-h-dvh flex-col bg-background text-foreground',
        className,
      )}
    >
      <SkipLink label={copy.actions.skipToContent} />

      <header className="sticky top-0 z-30 border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-4 md:gap-8">
            <BrandMark href="/app" codename={copy.brand.codename} />

            {!focused ? (
              <ResponsiveNav
                variant="horizontal"
                items={resolvedNavItems}
                pathname={pathname}
                locale={locale}
                ariaLabel={copy.landmarks.primaryNav}
              />
            ) : null}
          </div>

          <div
            aria-label={copy.landmarks.accountControls}
            className="flex shrink-0 items-center gap-1.5 sm:gap-2"
          >
            {focused && focusedExit ? focusedExit : null}

            <LanguageSwitcher
              locale={locale}
              onLocaleChange={onLocaleChange}
              localeHrefBuilder={localeHrefBuilder}
            />

            {identity ? (
              <span
                title={identity.displayName}
                className="hidden min-w-0 items-center gap-2 sm:flex"
              >
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-xs font-semibold text-accent-foreground"
                >
                  {identityInitial}
                </span>
                <span className="max-w-40 truncate text-sm font-medium text-foreground lg:max-w-52">
                  {identity.displayName}
                </span>
              </span>
            ) : null}

            {onSignOut ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                loading={signOutLoading}
                onClick={onSignOut}
                aria-label={copy.actions.signOut}
                className="min-w-11 text-muted-foreground hover:text-foreground sm:min-w-0"
              >
                <LogOut className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">{copy.actions.signOut}</span>
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className={cn(
          'mx-auto w-full max-w-7xl flex-1 space-y-8 px-4 py-8 outline-none sm:px-6 sm:py-10 lg:px-8 lg:py-12',
          !focused && resolvedNavItems.length > 0 ? 'pb-28 md:pb-12' : '',
        )}
      >
        {pageTitle ? <p className="sr-only">{pageTitle}</p> : null}
        {banner}
        <DemoNotice variant="synthetic" locale={locale} compact />
        {children}
      </main>

      {!focused ? (
        <ResponsiveNav
          variant="bottom"
          items={resolvedNavItems}
          pathname={pathname}
          locale={locale}
          ariaLabel={copy.landmarks.mobileNav}
        />
      ) : null}
    </div>
  );
}
