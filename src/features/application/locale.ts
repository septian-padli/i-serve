import type { UiLocale } from '@/lib/ui/types';

export type PageSearchParams = Promise<
  Record<string, string | string[] | undefined>
>;

export function resolveLocale(
  value: string | string[] | undefined,
  preferred?: UiLocale | null,
): UiLocale {
  return value === 'id' || value === 'en' ? value : (preferred ?? 'en');
}

export function localeHref(path: string, locale: UiLocale): string {
  return `${path}?locale=${locale}`;
}
