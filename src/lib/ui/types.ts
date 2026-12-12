export type UiLocale = 'en' | 'id';

export type UiRole = 'student' | 'lecturer';

export type NavIconKey =
  | 'house'
  | 'book-open'
  | 'history'
  | 'settings'
  | 'layout-dashboard'
  | 'images'
  | 'users'
  | 'chart-no-axes-combined'
  | 'mic'
  | 'route';

export interface UiIdentity {
  displayName: string;
  email?: string | null;
  role: UiRole;
}

export interface NavItemConfig {
  id: string;
  label: string;
  href: string;
  icon: NavIconKey;
  disabled?: boolean;
  unavailableLabel?: string;
  matchExact?: boolean;
}

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export interface LocaleSwitchProps {
  locale: UiLocale;
  onLocaleChange?: (nextLocale: UiLocale) => void;
  localeHrefBuilder?: (nextLocale: UiLocale) => string;
}
