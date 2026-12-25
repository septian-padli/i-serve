'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import { buildStudentNavItems } from '@/lib/ui/navigation';
import type { NavItemConfig, UiIdentity, UiLocale } from '@/lib/ui/types';
import { ResponsiveNav } from '@/components/patterns/responsive-nav';
import { Container } from './container';
import { AccountMenu } from './account-menu';
import { BrandMark } from './brand-mark';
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
  const settingsAvailable =
    !availableRoutes || availableRoutes.includes('/app/settings');

  return (
    <div
      lang={locale}
      className={cn(
        'application-surface flex min-h-dvh flex-col bg-background text-foreground',
        className,
      )}
    >
      <SkipLink label={copy.actions.skipToContent} />

      <header className="sticky top-0 z-30 border-b border-line bg-background/88 shadow-[var(--shadow-header)] backdrop-blur-md backdrop-saturate-150">
        {/* e2e bundle-boundary marker: keep this exact class string on the wrapper */}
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

            {identity ? (
              <AccountMenu
                locale={locale}
                identity={identity}
                onSignOut={onSignOut}
                signOutLoading={signOutLoading}
                settingsHref={settingsAvailable ? '/app/settings' : undefined}
                currentPath={pathname}
              />
            ) : null}
          </div>
        </div>
      </header>

      <Container
        as="main"
        id="main-content"
        size="wide"
        tabIndex={-1}
        className={cn(
          'flex-1 space-y-8 pt-[var(--gutter-block-start)] pb-8 outline-none sm:pb-10 lg:pb-12',
          !focused && resolvedNavItems.length > 0
            ? 'pb-28 md:pb-10 lg:pb-12'
            : '',
        )}
      >
        {pageTitle ? <p className="sr-only !mb-0">{pageTitle}</p> : null}
        {banner}
        {children}
      </Container>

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
