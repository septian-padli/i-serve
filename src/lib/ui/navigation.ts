import { getUiCopy } from './i18n';
import type { NavItemConfig, UiLocale } from './types';

export interface NavBuildOptions {
  /**
   * Routes currently implemented and navigable. When provided, routes outside this
   * set are either disabled (when showUnavailable is true) or omitted so no dead
   * links are rendered.
   */
  availableRoutes?: readonly string[];
  /**
   * Whether unavailable routes remain visible as explicitly disabled items
   * instead of being omitted. Defaults to false (omit absent destinations).
   */
  showUnavailable?: boolean;
}

function applyAvailability(
  items: readonly NavItemConfig[],
  locale: UiLocale,
  options?: NavBuildOptions,
): NavItemConfig[] {
  const available = options?.availableRoutes;
  if (!available) {
    return [...items];
  }

  const copy = getUiCopy(locale);
  const availableSet = new Set(available);
  const result: NavItemConfig[] = [];

  for (const item of items) {
    if (availableSet.has(item.href)) {
      result.push(item);
    } else if (options?.showUnavailable) {
      result.push({
        ...item,
        disabled: true,
        unavailableLabel: copy.nav.comingSoon,
      });
    }
  }

  return result;
}

export function buildStudentNavItems(
  locale: UiLocale,
  options?: NavBuildOptions,
): NavItemConfig[] {
  const copy = getUiCopy(locale);
  const base: NavItemConfig[] = [
    {
      id: 'student_home',
      label: copy.nav.student.home,
      href: '/app',
      icon: 'house',
      matchExact: true,
    },
    {
      id: 'student_learning',
      label: copy.nav.student.learning,
      href: '/app/learning',
      icon: 'book-open',
    },
    {
      id: 'student_history',
      label: copy.nav.student.history,
      href: '/app/history',
      icon: 'history',
    },
    {
      id: 'student_settings',
      label: copy.nav.student.settings,
      href: '/app/settings',
      icon: 'settings',
    },
  ];

  return applyAvailability(base, locale, options);
}

export function buildLecturerNavItems(
  locale: UiLocale,
  options?: NavBuildOptions,
): NavItemConfig[] {
  const copy = getUiCopy(locale);
  const base: NavItemConfig[] = [
    {
      id: 'lecturer_dashboard',
      label: copy.nav.lecturer.dashboard,
      href: '/admin',
      icon: 'layout-dashboard',
      matchExact: true,
    },
    {
      id: 'lecturer_learning',
      label: copy.nav.lecturer.learning,
      href: '/admin/learning',
      icon: 'book-open',
    },
    {
      id: 'lecturer_banners',
      label: copy.nav.lecturer.banners,
      href: '/admin/banners',
      icon: 'images',
    },
    {
      id: 'lecturer_users',
      label: copy.nav.lecturer.users,
      href: '/admin/users',
      icon: 'users',
    },
    {
      id: 'lecturer_results',
      label: copy.nav.lecturer.results,
      href: '/admin/results',
      icon: 'chart-no-axes-combined',
    },
    {
      id: 'lecturer_settings',
      label: copy.nav.lecturer.settings,
      href: '/admin/settings',
      icon: 'settings',
    },
  ];

  return applyAvailability(base, locale, options);
}

export function isNavItemActive(
  pathname: string,
  item: Pick<NavItemConfig, 'href' | 'matchExact' | 'disabled'>,
): boolean {
  if (item.disabled) {
    return false;
  }
  const hashIndex = pathname.indexOf('#');
  const hashPart = hashIndex >= 0 ? pathname.slice(hashIndex) : '';
  const base =
    (hashIndex >= 0 ? pathname.slice(0, hashIndex) : pathname) || '/';
  if (hashPart) {
    return item.matchExact
      ? hashPart === item.href
      : base === item.href || base.startsWith(`${item.href}/`);
  }
  return item.matchExact
    ? base === item.href
    : base === item.href || base.startsWith(`${item.href}/`);
}
