'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import { buildStudentNavItems } from '@/lib/ui/navigation';
import type { NavItemConfig, UiIdentity, UiLocale } from '@/lib/ui/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
        'flex min-h-dvh flex-col bg-background text-foreground',
        className,
      )}
    >
      <SkipLink label={copy.actions.skipToContent} />

      <header className="sticky top-0 z-30 border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2.5 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-4 md:gap-6">
            <BrandMark
              href="/app"
              codename={copy.brand.codename}
              subtitle={copy.brand.moduleName}
            />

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
            className="flex shrink-0 items-center gap-2 sm:gap-3"
          >
            {focused && focusedExit ? focusedExit : null}

            <LanguageSwitcher
              locale={locale}
              onLocaleChange={onLocaleChange}
              localeHrefBuilder={localeHrefBuilder}
            />

            {identity ? (
              <div className="hidden items-center gap-2 sm:flex">
                <span className="max-w-36 truncate text-sm font-medium text-foreground">
                  {identity.displayName}
                </span>
                <Badge variant="default">{copy.roles[identity.role]}</Badge>
              </div>
            ) : null}

            {onSignOut ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={signOutLoading}
                onClick={onSignOut}
                aria-label={copy.actions.signOut}
                className="min-w-11 sm:min-w-0"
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
          'mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-6 outline-none sm:px-6 sm:py-8',
          !focused && resolvedNavItems.length > 0 ? 'pb-24 md:pb-10' : '',
        )}
      >
        {pageTitle ? (
          <p className="text-xs font-semibold uppercase tracking-wide text-secondary md:sr-only">
            {pageTitle}
          </p>
        ) : null}
        {banner}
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
