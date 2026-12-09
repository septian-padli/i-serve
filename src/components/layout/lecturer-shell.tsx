'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogOut, Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import { buildLecturerNavItems, isNavItemActive } from '@/lib/ui/navigation';
import type { NavItemConfig, UiIdentity, UiLocale } from '@/lib/ui/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { BrandMark } from './brand-mark';
import { LanguageSwitcher } from './language-switcher';
import { NavIcon } from './nav-icon';
import { SkipLink } from './skip-link';

export interface LecturerShellProps {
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
  defaultCollapsed?: boolean;
  className?: string;
  children: React.ReactNode;
}

interface SidebarNavListProps {
  items: readonly NavItemConfig[];
  pathname: string;
  collapsed: boolean;
  comingSoonLabel: string;
  onNavigate?: () => void;
}

function SidebarNavList({
  items,
  pathname,
  collapsed,
  comingSoonLabel,
  onNavigate,
}: SidebarNavListProps) {
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => {
        const active = isNavItemActive(pathname, item);

        if (item.disabled) {
          return (
            <li key={item.id}>
              <span
                aria-disabled="true"
                title={
                  collapsed
                    ? `${item.label} (${item.unavailableLabel ?? comingSoonLabel})`
                    : undefined
                }
                className={cn(
                  'flex min-h-11 cursor-not-allowed items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground opacity-65',
                  collapsed && 'justify-center px-2',
                )}
              >
                <NavIcon name={item.icon} className="size-4 shrink-0" />
                {!collapsed ? (
                  <>
                    <span className="min-w-0 flex-1 truncate">
                      {item.label}
                    </span>
                    <span className="shrink-0 rounded-sm bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {item.unavailableLabel ?? comingSoonLabel}
                    </span>
                  </>
                ) : null}
              </span>
            </li>
          );
        }

        return (
          <li key={item.id}>
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              title={collapsed ? item.label : undefined}
              className={cn(
                'flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sidebar-ring',
                collapsed && 'justify-center px-2',
                active
                  ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                  : 'text-sidebar-foreground hover:bg-muted',
              )}
            >
              <NavIcon name={item.icon} className="size-4 shrink-0" />
              {!collapsed ? (
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
              ) : (
                <span className="sr-only">{item.label}</span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function LecturerShell({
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
  defaultCollapsed = false,
  className,
  children,
}: LecturerShellProps) {
  const routerPathname = usePathname();
  const pathname = currentPath ?? routerPathname ?? '/admin';
  const copy = getUiCopy(locale);

  const [collapsed, setCollapsed] = React.useState(defaultCollapsed);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const sidebarNavId = React.useId();

  const resolvedNavItems = React.useMemo(
    () =>
      navItems ??
      buildLecturerNavItems(locale, {
        availableRoutes,
        showUnavailable: showUnavailableNav,
      }),
    [navItems, locale, availableRoutes, showUnavailableNav],
  );

  return (
    <div
      className={cn('flex min-h-dvh bg-background text-foreground', className)}
    >
      <SkipLink label={copy.actions.skipToContent} />

      {/* Desktop collapsible sidebar */}
      <aside
        id={sidebarNavId}
        className={cn(
          'hidden shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-150 lg:sticky lg:top-0 lg:flex lg:h-dvh',
          collapsed ? 'w-[4.5rem]' : 'w-64',
        )}
      >
        <div
          className={cn(
            'flex h-16 items-center border-b border-sidebar-border px-3',
            collapsed ? 'justify-center' : 'justify-between gap-2 px-4',
          )}
        >
          <BrandMark
            href="/admin"
            codename={copy.brand.codename}
            subtitle={copy.roles.lecturer}
            compact={collapsed}
          />
          {!collapsed ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-expanded={!collapsed}
              aria-controls={sidebarNavId}
              aria-label={copy.actions.collapseSidebar}
              onClick={() => setCollapsed(true)}
            >
              <PanelLeftClose className="size-4" aria-hidden="true" />
            </Button>
          ) : null}
        </div>

        <nav
          aria-label={copy.landmarks.sidebarNav}
          className="flex-1 overflow-y-auto p-3"
        >
          {collapsed ? (
            <div className="mb-2 flex justify-center">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-expanded={!collapsed}
                aria-controls={sidebarNavId}
                aria-label={copy.actions.expandSidebar}
                onClick={() => setCollapsed(false)}
              >
                <PanelLeftOpen className="size-4" aria-hidden="true" />
              </Button>
            </div>
          ) : null}
          <SidebarNavList
            items={resolvedNavItems}
            pathname={pathname}
            collapsed={collapsed}
            comingSoonLabel={copy.nav.comingSoon}
          />
        </nav>

        {identity || onSignOut ? (
          <div className="border-t border-sidebar-border p-3">
            {!collapsed && identity ? (
              <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {identity.displayName}
                  </p>
                  {identity.email ? (
                    <p className="truncate text-xs text-muted-foreground">
                      {identity.email}
                    </p>
                  ) : null}
                </div>
                <Badge variant="secondary">{copy.roles[identity.role]}</Badge>
              </div>
            ) : null}
            {onSignOut ? (
              <Button
                type="button"
                variant="outline"
                size={collapsed ? 'icon' : 'default'}
                loading={signOutLoading}
                onClick={onSignOut}
                aria-label={collapsed ? copy.actions.signOut : undefined}
                className={collapsed ? 'mx-auto flex' : 'w-full'}
              >
                <LogOut className="size-4" aria-hidden="true" />
                {!collapsed ? <span>{copy.actions.signOut}</span> : null}
              </Button>
            ) : null}
          </div>
        ) : null}
      </aside>

      {/* Mobile / tablet navigation drawer */}
      <Sheet
        open={mobileMenuOpen}
        onOpenChange={setMobileMenuOpen}
        title={`${copy.brand.codename} (${copy.roles.lecturer})`}
        closeLabel={copy.actions.closeMenu}
        side="left"
      >
        <nav aria-label={copy.landmarks.sidebarNav}>
          <SidebarNavList
            items={resolvedNavItems}
            pathname={pathname}
            collapsed={false}
            comingSoonLabel={copy.nav.comingSoon}
            onNavigate={() => setMobileMenuOpen(false)}
          />
        </nav>

        {identity || onSignOut ? (
          <div className="mt-6 border-t border-border pt-4">
            {identity ? (
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {identity.displayName}
                  </p>
                  {identity.email ? (
                    <p className="truncate text-xs text-muted-foreground">
                      {identity.email}
                    </p>
                  ) : null}
                </div>
                <Badge variant="secondary">{copy.roles[identity.role]}</Badge>
              </div>
            ) : null}
            {onSignOut ? (
              <Button
                type="button"
                variant="outline"
                loading={signOutLoading}
                onClick={() => {
                  setMobileMenuOpen(false);
                  onSignOut();
                }}
                className="w-full"
              >
                <LogOut className="size-4" aria-hidden="true" />
                <span>{copy.actions.signOut}</span>
              </Button>
            ) : null}
          </div>
        ) : null}
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-card px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="lg:hidden"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu className="size-4" aria-hidden="true" />
              <span>{copy.actions.openMenu}</span>
            </Button>
            {pageTitle ? (
              <p className="truncate text-base font-semibold text-foreground">
                {pageTitle}
              </p>
            ) : null}
          </div>

          <div
            aria-label={copy.landmarks.accountControls}
            className="flex shrink-0 items-center gap-2 sm:gap-3"
          >
            <LanguageSwitcher
              locale={locale}
              onLocaleChange={onLocaleChange}
              localeHrefBuilder={localeHrefBuilder}
            />
            {identity ? (
              <div className="hidden items-center gap-2 sm:flex lg:hidden">
                <span className="max-w-36 truncate text-sm font-medium text-foreground">
                  {identity.displayName}
                </span>
                <Badge variant="secondary">{copy.roles[identity.role]}</Badge>
              </div>
            ) : null}
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 outline-none sm:px-6 sm:py-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
