'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { LogOut, Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import { buildLecturerNavItems } from '@/lib/ui/navigation';
import type { NavItemConfig, UiIdentity, UiLocale } from '@/lib/ui/types';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Sheet } from '@/components/ui/sheet';
import { ConfirmDialog } from '@/components/patterns/confirm-dialog';
import { ResponsiveNav } from '@/components/patterns/responsive-nav';
import { BrandMark } from './brand-mark';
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
  banner?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export function LecturerShell({
  locale,
  identity,
  navItems,
  availableRoutes,
  showUnavailableNav = false,
  currentPath,
  onSignOut,
  signOutLoading = false,
  defaultCollapsed = false,
  banner,
  className,
  children,
}: LecturerShellProps) {
  const routerPathname = usePathname();
  const pathname = currentPath ?? routerPathname ?? '/admin';
  const copy = getUiCopy(locale);

  const [collapsed, setCollapsed] = React.useState(defaultCollapsed);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = React.useState(false);
  const sidebarNavId = React.useId();
  const drawerNavId = React.useId();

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
      lang={locale}
      className={cn(
        'application-surface flex min-h-dvh bg-background font-sans text-foreground selection:bg-primary-subtle',
        className,
      )}
    >
      <SkipLink label={copy.actions.skipToContent} />

      {/* Desktop collapsible sidebar */}
      <aside
        id={sidebarNavId}
        className={cn(
          'hidden shrink-0 flex-col border-r border-border bg-card text-card-foreground transition-[width] duration-150 lg:sticky lg:top-0 lg:flex lg:h-dvh',
          collapsed ? 'w-[4.5rem]' : 'w-64',
        )}
      >
        <div
          className={cn(
            'flex h-16 shrink-0 items-center border-b border-border px-3',
            collapsed ? 'justify-center' : 'justify-between gap-2 px-4',
          )}
        >
          <BrandMark
            href="/admin"
            codename={copy.brand.codename}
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
              className="text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <PanelLeftClose className="size-4" aria-hidden="true" />
            </Button>
          ) : null}
        </div>

        <nav
          aria-label={copy.landmarks.sidebarNav}
          className="flex-1 overflow-y-auto px-3 py-4"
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
                className="text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <PanelLeftOpen className="size-4" aria-hidden="true" />
              </Button>
            </div>
          ) : null}
          <ResponsiveNav
            variant="sidebar"
            items={resolvedNavItems}
            pathname={pathname}
            locale={locale}
            collapsed={collapsed}
          />
        </nav>

        {identity || onSignOut ? (
          <div className="border-t border-border p-3">
            {!collapsed && identity ? (
              <div className="mb-2.5 min-w-0 px-1">
                <p className="truncate text-sm font-medium text-foreground">
                  {identity.displayName}
                </p>
                {identity.email ? (
                  <p className="truncate text-xs text-muted-foreground">
                    {identity.email}
                  </p>
                ) : null}
              </div>
            ) : null}
            {onSignOut ? (
              <Button
                type="button"
                variant="outline"
                size={collapsed ? 'icon' : 'default'}
                loading={signOutLoading}
                onClick={() => setSignOutConfirmOpen(true)}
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
        locale={locale}
        headerSlot={
          <BrandMark
            href="/admin"
            codename={copy.brand.codename}
            subtitle={copy.roles.lecturer}
          />
        }
        closeLabel={copy.actions.closeMenu}
        side="top"
        className="border-border bg-card text-card-foreground"
      >
        <div className="flex flex-col gap-3">
          <nav id={drawerNavId} aria-label={copy.landmarks.sidebarNav}>
            <ResponsiveNav
              variant="drawer"
              items={resolvedNavItems}
              pathname={pathname}
              locale={locale}
              onNavigate={() => setMobileMenuOpen(false)}
            />
          </nav>

          {identity || onSignOut ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              {identity ? (
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">
                    {identity.displayName}
                  </p>
                  {identity.email ? (
                    <p className="truncate text-xs text-muted-foreground">
                      {identity.email}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {onSignOut ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={signOutLoading}
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setSignOutConfirmOpen(true);
                  }}
                  className="min-h-11 shrink-0"
                >
                  <LogOut className="size-4" aria-hidden="true" />
                  <span>{copy.actions.signOut}</span>
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </Sheet>

      {onSignOut ? (
        <ConfirmDialog
          open={signOutConfirmOpen}
          onOpenChange={setSignOutConfirmOpen}
          title={copy.actions.signOutConfirmTitle}
          description={copy.actions.signOutConfirmDescription}
          confirmLabel={copy.actions.signOut}
          confirmIcon={<LogOut aria-hidden="true" />}
          variant="destructive"
          loading={signOutLoading}
          locale={locale}
          onConfirm={() => {
            setSignOutConfirmOpen(false);
            onSignOut();
          }}
        />
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile / tablet sticky topbar: logo on left, menu button on right */}
        <header className="sticky top-0 z-30 border-b border-border bg-card text-card-foreground shadow-[var(--shadow-header)] lg:hidden">
          <div className="mx-auto flex h-16 max-w-[var(--container-wide)] items-center justify-between gap-3 px-[var(--gutter-inline)]">
            <BrandMark
              href="/admin"
              codename={copy.brand.codename}
              subtitle={copy.roles.lecturer}
            />
            <IconButton
              variant="outline"
              size="default"
              label={copy.actions.openMenu}
              icon={<Menu aria-hidden="true" />}
              aria-expanded={mobileMenuOpen}
              aria-controls={drawerNavId}
              onClick={() => setMobileMenuOpen(true)}
            />
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[var(--container-wide)] flex-1 space-y-6 px-[var(--gutter-inline)] pt-[var(--gutter-block-start)] pb-8 outline-none sm:pb-10 lg:pb-12"
        >
          {banner}
          {children}
        </main>
      </div>
    </div>
  );
}
