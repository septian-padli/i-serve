import Link from 'next/link';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import { isNavItemActive } from '@/lib/ui/navigation';
import type { NavItemConfig, UiLocale } from '@/lib/ui/types';
import { NavIcon } from '@/components/layout/nav-icon';

export interface ResponsiveNavProps {
  items: readonly NavItemConfig[];
  pathname: string;
  locale?: UiLocale;
  variant: 'horizontal' | 'bottom' | 'sidebar' | 'drawer';
  collapsed?: boolean;
  ariaLabel?: string;
  onNavigate?: () => void;
  className?: string;
}

/**
 * Shared navigation renderer across Student top/bottom bars and Lecturer
 * sidebar/drawer surfaces, ensuring consistent active states and 44px touch targets.
 */
export function ResponsiveNav({
  items,
  pathname,
  locale = 'en',
  variant,
  collapsed = false,
  ariaLabel,
  onNavigate,
  className,
}: ResponsiveNavProps) {
  const copy = getUiCopy(locale);
  const comingSoonLabel = copy.nav.comingSoon;

  if (variant === 'horizontal') {
    return (
      <nav
        aria-label={ariaLabel ?? copy.landmarks.primaryNav}
        className={cn('hidden items-center gap-1 md:flex', className)}
      >
        {items.map((item) => {
          const active = isNavItemActive(pathname, item);
          if (item.disabled) {
            return (
              <span
                key={item.id}
                aria-disabled="true"
                title={item.unavailableLabel ?? comingSoonLabel}
                className="inline-flex min-h-11 cursor-not-allowed items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground opacity-65"
              >
                <NavIcon name={item.icon} className="size-4 shrink-0" />
                <span>{item.label}</span>
                <span className="rounded-sm bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {item.unavailableLabel ?? comingSoonLabel}
                </span>
              </span>
            );
          }

          return (
            <Link
              key={item.id}
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'inline-flex min-h-11 items-center gap-1.5 border-b-2 px-3 py-2 text-sm transition-colors duration-150',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                active
                  ? 'border-primary font-semibold text-primary'
                  : 'border-transparent font-medium text-muted-foreground hover:text-foreground',
              )}
            >
              <NavIcon
                name={item.icon}
                className={cn(
                  'size-4 shrink-0',
                  active ? 'text-primary' : 'text-muted-foreground',
                )}
              />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    );
  }

  if (variant === 'bottom') {
    if (items.length === 0) {
      return null;
    }

    return (
      <nav
        aria-label={ariaLabel ?? copy.landmarks.mobileNav}
        className={cn(
          'fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden',
          className,
        )}
      >
        <ul
          className="mx-auto grid max-w-md gap-1 rounded-full border border-line bg-card/95 p-1.5 shadow-[0_18px_40px_-26px_rgba(33,23,48,0.5)] backdrop-blur-md backdrop-saturate-150"
          style={{
            gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
          }}
        >
          {items.map((item) => {
            const active = isNavItemActive(pathname, item);
            if (item.disabled) {
              return (
                <li key={item.id} className="min-w-0">
                  <span
                    aria-disabled="true"
                    className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1.5 text-[11px] font-medium text-muted-foreground opacity-60"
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
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1.5 text-[11px] transition-colors duration-150',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                    active
                      ? 'bg-primary-subtle font-semibold text-accent-foreground'
                      : 'font-medium text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  <NavIcon
                    name={item.icon}
                    className={cn(
                      'size-5 shrink-0',
                      active ? 'text-primary' : 'text-muted-foreground',
                    )}
                  />
                  <span className="max-w-full truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  const isSidebarCollapsed = variant === 'sidebar' && collapsed;

  return (
    <ul className={cn('flex flex-col gap-1', className)}>
      {items.map((item) => {
        const active = isNavItemActive(pathname, item);

        if (item.disabled) {
          return (
            <li key={item.id}>
              <span
                aria-disabled="true"
                title={
                  isSidebarCollapsed
                    ? `${item.label} (${item.unavailableLabel ?? comingSoonLabel})`
                    : undefined
                }
                className={cn(
                  'flex min-h-11 cursor-not-allowed items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground opacity-65',
                  isSidebarCollapsed && 'justify-center px-2',
                )}
              >
                <NavIcon name={item.icon} className="size-4 shrink-0" />
                {!isSidebarCollapsed ? (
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
              title={isSidebarCollapsed ? item.label : undefined}
              className={cn(
                'flex min-h-11 items-center gap-3 rounded-md border-l-2 px-3 py-2 text-sm transition-colors duration-150',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sidebar-ring',
                isSidebarCollapsed && 'justify-center border-l-0 px-2',
                active
                  ? 'border-primary bg-sidebar-accent font-semibold text-sidebar-accent-foreground'
                  : 'border-transparent font-medium text-sidebar-foreground hover:bg-muted',
              )}
            >
              <NavIcon name={item.icon} className="size-4 shrink-0" />
              {!isSidebarCollapsed ? (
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
