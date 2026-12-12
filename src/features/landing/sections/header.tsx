'use client';

import Link from 'next/link';
import * as React from 'react';
import { Menu } from 'lucide-react';

import { BrandMark } from '@/components/layout/brand-mark';
import { LanguageSwitcher } from '@/components/layout/language-switcher';
import { ResponsiveNav } from '@/components/patterns/responsive-nav';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Sheet } from '@/components/ui/sheet';
import type { UiDictionary } from '@/lib/ui/i18n';
import type { NavItemConfig, UiLocale } from '@/lib/ui/types';
import type { LandingCopy } from '../landing-copy';

export interface LandingHeaderProps {
  copy: LandingCopy;
  uiCopy: UiDictionary;
  locale: UiLocale;
  loginHref: string;
  registerHref: string;
  dashboardHref?: string | null;
  idHref: string;
  enHref: string;
}

export function LandingHeader({
  copy,
  uiCopy,
  locale,
  loginHref,
  registerHref,
  dashboardHref = null,
  idHref,
  enHref,
}: LandingHeaderProps) {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const closeMenu = () => setMenuOpen(false);
  const pathname = locale === 'id' ? '/?locale=id' : '/';
  const localeHrefBuilder = (next: UiLocale) =>
    next === 'id' ? idHref : enHref;
  const sectionNavItems: readonly NavItemConfig[] = [
    {
      id: 'activities',
      label: copy.nav.links.activities,
      href: '#activities',
      icon: 'mic',
      matchExact: true,
    },
    {
      id: 'start',
      label: copy.nav.links.start,
      href: '#start',
      icon: 'route',
      matchExact: true,
    },
  ];

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md">
        <div className="landing-wrap landing-wrap--wide flex h-16 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-7">
            <BrandMark
              href={pathname}
              codename={uiCopy.brand.codename}
              subtitle={uiCopy.brand.moduleName}
              className="text-[var(--ink)]"
            />
            <ResponsiveNav
              variant="horizontal"
              items={sectionNavItems}
              pathname={pathname}
              locale={locale}
              ariaLabel={copy.nav.pageSectionsLabel}
              className="hidden items-center gap-4 md:hidden lg:flex"
            />
          </div>

          <nav
            aria-label={copy.nav.primaryNavLabel}
            className="flex items-center gap-1.5"
          >
            <div className="hidden lg:block">
              <LanguageSwitcher
                variant="segmented"
                locale={locale}
                localeHrefBuilder={localeHrefBuilder}
              />
            </div>
            {dashboardHref ? (
              <span className="hidden lg:inline-flex">
                <Button asChild variant="default" size="sm">
                  <Link href={dashboardHref}>{copy.nav.dashboardCta}</Link>
                </Button>
              </span>
            ) : (
              <>
                <span className="hidden lg:inline-flex">
                  <Button asChild variant="outline" size="sm">
                    <Link href={loginHref}>{uiCopy.actions.signIn}</Link>
                  </Button>
                </span>
                <span className="hidden lg:inline-flex">
                  <Button asChild variant="default" size="sm">
                    <Link href={registerHref}>{uiCopy.actions.register}</Link>
                  </Button>
                </span>
              </>
            )}

            <IconButton
              className="lg:hidden"
              variant="ghost"
              label={copy.nav.menuLabel}
              icon={<Menu aria-hidden="true" className="size-4" />}
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            />
          </nav>
        </div>
      </header>

      <Sheet
        open={menuOpen}
        onOpenChange={setMenuOpen}
        title={copy.nav.menuTitle}
        closeLabel={copy.nav.menuCloseLabel}
        headerSlot={
          <BrandMark
            href={pathname}
            codename={uiCopy.brand.codename}
            subtitle={uiCopy.brand.moduleName}
            className="text-[var(--ink)]"
          />
        }
        side="top"
        className="landing-sheet"
      >
        <nav aria-label={copy.nav.pageSectionsLabel}>
          <ResponsiveNav
            variant="drawer"
            items={sectionNavItems}
            pathname={pathname}
            locale={locale}
            onNavigate={closeMenu}
            className="gap-0.5"
          />
        </nav>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <LanguageSwitcher
            variant="segmented"
            locale={locale}
            localeHrefBuilder={localeHrefBuilder}
          />
          {dashboardHref ? (
            <Button asChild variant="default" size="sm">
              <Link href={dashboardHref} onClick={closeMenu}>
                {copy.nav.dashboardCta}
              </Link>
            </Button>
          ) : (
            <div className="flex items-center gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href={loginHref} onClick={closeMenu}>
                  {uiCopy.actions.signIn}
                </Link>
              </Button>
              <Button asChild variant="default" size="sm">
                <Link href={registerHref} onClick={closeMenu}>
                  {uiCopy.actions.register}
                </Link>
              </Button>
            </div>
          )}
        </div>
      </Sheet>
    </>
  );
}
