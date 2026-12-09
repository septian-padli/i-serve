'use client';

import Link from 'next/link';
import { Globe } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy, UI_LOCALES } from '@/lib/ui/i18n';
import type { LocaleSwitchProps, UiLocale } from '@/lib/ui/types';

export interface LanguageSwitcherProps extends LocaleSwitchProps {
  className?: string;
}

export function LanguageSwitcher({
  locale,
  onLocaleChange,
  localeHrefBuilder,
  className,
}: LanguageSwitcherProps) {
  const copy = getUiCopy(locale);

  const labels: Record<UiLocale, { short: string; full: string }> = {
    en: { short: copy.locale.english, full: 'English' },
    id: { short: copy.locale.indonesian, full: 'Bahasa Indonesia' },
  };

  return (
    <div
      role="group"
      aria-label={copy.locale.label}
      className={cn(
        'inline-flex items-center rounded-md border border-border bg-card p-0.5',
        className,
      )}
    >
      <span
        className="hidden items-center px-2 text-muted-foreground sm:inline-flex"
        aria-hidden="true"
      >
        <Globe className="size-4" />
      </span>
      {UI_LOCALES.map((itemLocale) => {
        const isActive = locale === itemLocale;
        const itemClass = cn(
          'inline-flex min-h-10 min-w-10 items-center justify-center rounded-sm px-2.5 text-xs font-semibold transition-colors duration-150 sm:min-h-8 sm:min-w-8',
          'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
          isActive
            ? 'bg-accent text-accent-foreground'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
        );

        if (localeHrefBuilder) {
          return (
            <Link
              key={itemLocale}
              href={localeHrefBuilder(itemLocale)}
              aria-current={isActive ? 'true' : undefined}
              aria-label={labels[itemLocale].full}
              className={itemClass}
            >
              {labels[itemLocale].short}
            </Link>
          );
        }

        return (
          <button
            key={itemLocale}
            type="button"
            disabled={!onLocaleChange}
            aria-pressed={isActive}
            aria-label={labels[itemLocale].full}
            onClick={() => onLocaleChange?.(itemLocale)}
            className={cn(
              itemClass,
              onLocaleChange ? 'cursor-pointer' : 'cursor-default',
            )}
          >
            {labels[itemLocale].short}
          </button>
        );
      })}
    </div>
  );
}
