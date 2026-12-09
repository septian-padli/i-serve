import { DEFAULT_UI_LOCALE, isUiLocale } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';

export type PageSearchParams = Promise<
  Record<string, string | string[] | undefined>
>;

export function resolveLocale(
  value: string | string[] | undefined,
  preferred?: UiLocale | null,
): UiLocale {
  return isUiLocale(value) ? value : (preferred ?? DEFAULT_UI_LOCALE);
}

export function localeHref(path: string, locale: UiLocale): string {
  return `${path}?locale=${locale}`;
}

/**
 * Rebuilds a locale link from the current location so switching EN/ID keeps the
 * pathname and every other query value (for example reset tokens and filters).
 */
export function localeHrefWithQuery(
  pathname: string,
  search: string,
  locale: UiLocale,
): string {
  const params = new URLSearchParams(search);
  params.set('locale', locale);
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}
