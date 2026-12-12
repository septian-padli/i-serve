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
  sceneNavItems: readonly NavItemConfig[];
  scenePathname: string;
  loginHref: string;
  registerHref: string;
  dashboardHref?: string | null;
  idHref: string;
  enHref: string;
  onLocaleChange: (nextLocale: UiLocale) => void;
}

export function LandingHeader({
  copy,
  uiCopy,
  locale,
  sceneNavItems,
  scenePathname,
  loginHref,
  registerHref,
  dashboardHref = null,
  idHref,
  enHref,
  onLocaleChange,
}: LandingHeaderProps) {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const closeMenu = () => setMenuOpen(false);

  return (
    <>
      <header className="landing-header">
        <div className="landing-wrap landing-wrap--wide flex h-[4.25rem] items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-7">
            <BrandMark
              href={locale === 'id' ? '/?locale=id' : '/'}
              codename={uiCopy.brand.codename}
              subtitle={uiCopy.brand.moduleName}
              className="text-[var(--ink)]"
            />
            <ResponsiveNav
              variant="horizontal"
              items={sceneNavItems}
              pathname={scenePathname}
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
                variant="dropdown"
                locale={locale}
                onLocaleChange={onLocaleChange}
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
            href={locale === 'id' ? '/?locale=id' : '/'}
            codename={uiCopy.brand.codename}
            subtitle={uiCopy.brand.moduleName}
            className="text-[var(--ink)]"
          />
        }
        side="top"
        className="landing-sheet"
      >
        <ResponsiveNav
          variant="drawer"
          items={sceneNavItems}
          pathname={scenePathname}
          locale={locale}
          onNavigate={closeMenu}
          className="gap-0.5"
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
          <LanguageSwitcher
            locale={locale}
            localeHrefBuilder={(next) => (next === 'id' ? idHref : enHref)}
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
