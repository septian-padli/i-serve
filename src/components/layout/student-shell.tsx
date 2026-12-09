'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import { buildStudentNavItems, isNavItemActive } from '@/lib/ui/navigation';
import type { NavItemConfig, UiIdentity, UiLocale } from '@/lib/ui/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { BrandMark } from './brand-mark';
import { LanguageSwitcher } from './language-switcher';
import { NavIcon } from './nav-icon';
import { SkipLink } from './skip-link';

export interface StudentShellProps {
  locale: UiLocale;
  onLocaleChange?: (nextLocale: UiLocale) => void;
  localeHrefBuilder?: (nextLocale: UiLocale) => string;
  identity?: UiIdentity | null;
  navItems?: readonly NavItemConfig[];
  availableRoutes?: readonly string[];
  showUnavailableNav?: boolean;
  currentPath?: string;
  onSignOut?: () => void;
  signOutLoading?: boolean;
  focused?: boolean;
  focusedExit?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export function StudentShell({
  locale,
  onLocaleChange,
  localeHrefBuilder,
  identity,
  navItems,
  availableRoutes,
  showUnavailableNav = false,
  currentPath,
  onSignOut,
  signOutLoading = false,
  focused = false,
  focusedExit,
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
      className={cn(
        'flex min-h-dvh flex-col bg-background text-foreground',
        className,
      )}
    >
      <SkipLink label={copy.actions.skipToContent} />

      <header className="sticky top-0 z-30 border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-6">
            <BrandMark
              href="/app"
              codename={copy.brand.codename}
              subtitle={copy.brand.moduleName}
            />

            {!focused ? (
              <nav
                aria-label={copy.landmarks.primaryNav}
                className="hidden items-center gap-1 md:flex"
              >
                {resolvedNavItems.map((item) => {
                  const active = isNavItemActive(pathname, item);
                  if (item.disabled) {
                    return (
                      <span
                        key={item.id}
                        aria-disabled="true"
                        title={item.unavailableLabel ?? copy.nav.comingSoon}
                        className="inline-flex min-h-11 cursor-not-allowed items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground opacity-65"
                      >
                        <NavIcon name={item.icon} className="size-4 shrink-0" />
                        <span>{item.label}</span>
                        <span className="rounded-sm bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                          {item.unavailableLabel ?? copy.nav.comingSoon}
                        </span>
                      </span>
                    );
                  }

                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'inline-flex min-h-11 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150',
                        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                        active
                          ? 'bg-accent text-accent-foreground'
                          : 'text-foreground hover:bg-muted',
                      )}
                    >
                      <NavIcon name={item.icon} className="size-4 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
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
          'mx-auto w-full max-w-6xl flex-1 px-4 py-6 outline-none sm:px-6 sm:py-8',
          !focused && resolvedNavItems.length > 0 ? 'pb-24 md:pb-10' : '',
        )}
      >
        {children}
      </main>

      {!focused && resolvedNavItems.length > 0 ? (
        <nav
          aria-label={copy.landmarks.mobileNav}
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          <ul
            className="mx-auto grid max-w-lg"
            style={{
              gridTemplateColumns: `repeat(${resolvedNavItems.length}, minmax(0, 1fr))`,
            }}
          >
            {resolvedNavItems.map((item) => {
              const active = isNavItemActive(pathname, item);
              if (item.disabled) {
                return (
                  <li key={item.id} className="min-w-0">
                    <span
                      aria-disabled="true"
                      className="flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium text-muted-foreground opacity-60"
                    >
                      <NavIcon name={item.icon} className="size-5 shrink-0" />
                      <span className="max-w-full truncate">{item.label}</span>
                    </span>
                  </li>
                );
              }

              return (
                <li key={item.id} className="min-w-0">
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex min-h-14 flex-col items-center justify-center gap-0.5 border-t-2 px-1 py-1.5 text-[11px] font-medium transition-colors duration-150',
                      'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring',
                      active
                        ? 'border-primary bg-primary-subtle text-accent-foreground'
                        : 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    <NavIcon name={item.icon} className="size-5 shrink-0" />
                    <span className="max-w-full truncate">{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}
    </div>
  );
}
