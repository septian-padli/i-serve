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
  const [polarity, setPolarity] = React.useState<'light' | 'night'>('light');
  const closeMenu = () => setMenuOpen(false);

  React.useEffect(() => {
    if (!('IntersectionObserver' in window)) return;

    const hero = document.getElementById('hero');
    if (!hero) return;

    // A restored scroll position or an anchor landing must start correctly.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first-frame sync to an external scroll position before the observer callback.
    setPolarity(hero.getBoundingClientRect().bottom <= 64 ? 'night' : 'light');

    const observer = new IntersectionObserver(
      ([entry]) => setPolarity(entry.isIntersecting ? 'light' : 'night'),
      { rootMargin: '-64px 0px 0px 0px', threshold: 0 },
    );
    observer.observe(hero);
    return () => observer.disconnect();
  }, []);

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
      <header className="landing-header" data-polarity={polarity}>
        <span aria-hidden="true" className="landing-header__ambient" />
        <div className="landing-header__inner landing-wrap landing-wrap--wide flex h-16 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-7">
            <BrandMark
              href={pathname}
              codename={uiCopy.brand.codename}
              subtitle={uiCopy.brand.moduleName}
            />
            <ResponsiveNav
              variant="horizontal"
              items={sectionNavItems}
              pathname={pathname}
              locale={locale}
              ariaLabel={copy.nav.pageSectionsLabel}
              className="landing-header__sections hidden items-center gap-4 md:hidden lg:flex"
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
