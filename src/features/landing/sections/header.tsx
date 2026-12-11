'use client';

import Link from 'next/link';
import * as React from 'react';
import { Menu, X } from 'lucide-react';

import { BrandMark } from '@/components/layout/brand-mark';
import { LanguageSwitcher } from '@/components/layout/language-switcher';
import { ResponsiveNav } from '@/components/patterns/responsive-nav';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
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
  menuRef: React.RefObject<HTMLDetailsElement | null>;
  onMenuKeyDown: (event: React.KeyboardEvent<HTMLDetailsElement>) => void;
  onCloseMenu: () => void;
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
  menuRef,
  onMenuKeyDown,
  onCloseMenu,
}: LandingHeaderProps) {
  return (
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
          <div className="hidden sm:block">
            <LanguageSwitcher
              variant="dropdown"
              locale={locale}
              onLocaleChange={onLocaleChange}
            />
          </div>
          {dashboardHref ? (
            <span>
              <Button asChild variant="default" size="sm">
                <Link href={dashboardHref}>{copy.nav.dashboardCta}</Link>
              </Button>
            </span>
          ) : (
            <>
              <span className="hidden md:block">
                <Button asChild variant="outline" size="sm">
                  <Link href={loginHref}>{uiCopy.actions.signIn}</Link>
                </Button>
              </span>
              <span className="hidden sm:block">
                <Button asChild variant="default" size="sm">
                  <Link href={registerHref}>{uiCopy.actions.register}</Link>
                </Button>
              </span>
            </>
          )}

          <details
            ref={menuRef}
            className="relative lg:hidden"
            onKeyDown={onMenuKeyDown}
          >
            <summary
              aria-label={copy.nav.menuLabel}
              className="inline-flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-full marker:hidden [&::-webkit-details-marker]:hidden"
            >
              <Menu aria-hidden="true" className="size-4" />
            </summary>
            <div className="landing-menu-panel absolute right-0 top-[calc(100%+0.6rem)] z-50 flex w-[min(18rem,calc(100vw-2rem))] flex-col gap-1 rounded-2xl p-4">
              <div className="flex items-center justify-between pb-2">
                <span className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                  {copy.nav.menuTitle}
                </span>
                <IconButton
                  variant="outline"
                  size="sm"
                  label={copy.nav.menuCloseLabel}
                  icon={<X aria-hidden="true" className="size-4" />}
                  onClick={onCloseMenu}
                />
              </div>
              <ResponsiveNav
                variant="drawer"
                items={sceneNavItems}
                pathname={scenePathname}
                locale={locale}
                onNavigate={onCloseMenu}
                className="gap-0.5"
              />
              <div className="my-2 h-px bg-[var(--line)]" />
              <div className="pb-2">
                <LanguageSwitcher
                  locale={locale}
                  localeHrefBuilder={(next) =>
                    next === 'id' ? idHref : enHref
                  }
                />
              </div>
              {dashboardHref ? (
                <Button asChild variant="default" size="sm">
                  <Link
                    href={dashboardHref}
                    onClick={onCloseMenu}
                    className="mt-2"
                  >
                    {copy.nav.dashboardCta}
                  </Link>
                </Button>
              ) : (
                <>
                  <Link
                    href={loginHref}
                    onClick={onCloseMenu}
                    className="landing-nav-link text-[var(--ink)]"
                  >
                    {uiCopy.actions.signIn}
                  </Link>
                  <Button asChild variant="default" size="sm">
                    <Link
                      href={registerHref}
                      onClick={onCloseMenu}
                      className="mt-2"
                    >
                      {uiCopy.actions.register}
                    </Link>
                  </Button>
                </>
              )}
            </div>
          </details>
        </nav>
      </div>
    </header>
  );
}
