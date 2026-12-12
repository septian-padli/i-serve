'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Globe } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/ui/cn';
import { getUiCopy, UI_LOCALES } from '@/lib/ui/i18n';
import type { LocaleSwitchProps, UiLocale } from '@/lib/ui/types';

export interface LanguageSwitcherProps extends LocaleSwitchProps {
  className?: string;
  variant?: 'segmented' | 'dropdown';
  /** `full` spells out language names for settings surfaces; `short` shows EN/ID chrome. */
  labelStyle?: 'short' | 'full';
}

export function LanguageSwitcher({
  locale,
  onLocaleChange,
  localeHrefBuilder,
  className,
  variant = 'segmented',
  labelStyle = 'short',
}: LanguageSwitcherProps) {
  const copy = getUiCopy(locale);
  const router = useRouter();

  const labels: Record<UiLocale, { short: string; full: string }> = {
    en: { short: copy.locale.english, full: 'English' },
    id: { short: copy.locale.indonesian, full: 'Bahasa Indonesia' },
  };

  // The landing has no in-page locale state: it switches locale through a
  // locale-scoped href, so the dropdown navigates instead of setting state.
  const handleDropdownChange = (next: UiLocale) => {
    if (onLocaleChange) {
      onLocaleChange(next);
      return;
    }

    const href = localeHrefBuilder?.(next);
    if (href) router.push(href);
  };

  if (variant === 'dropdown') {
    return (
      <Select
        value={locale}
        onValueChange={(next) => handleDropdownChange(next as UiLocale)}
        disabled={!onLocaleChange && !localeHrefBuilder}
      >
        <SelectTrigger
          size="sm"
          aria-label={copy.locale.label}
          className={cn(
            'w-auto gap-1.5 rounded-md border-transparent bg-transparent px-2.5 text-[0.82rem] font-semibold text-foreground shadow-none hover:bg-transparent sm:text-[0.82rem]',
            className,
          )}
        >
          <Globe className="size-4 text-muted-foreground" aria-hidden="true" />
          <SelectValue>{locale.toUpperCase()}</SelectValue>
        </SelectTrigger>
        <SelectContent align="end">
          <SelectGroup>
            {UI_LOCALES.map((itemLocale) => (
              <SelectItem key={itemLocale} value={itemLocale}>
                {labels[itemLocale].full}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    );
  }

  return (
    <div
      role="group"
      aria-label={copy.locale.label}
      className={cn(
        'inline-flex items-center gap-0.5 rounded-full bg-muted p-0.5',
        className,
      )}
    >
      {UI_LOCALES.map((itemLocale) => {
        const isActive = locale === itemLocale;
        const itemLabel =
          labelStyle === 'full'
            ? labels[itemLocale].full
            : labels[itemLocale].short;
        const itemClass = cn(
          'inline-flex min-h-11 items-center justify-center rounded-full text-xs font-semibold transition-colors duration-150',
          'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
          labelStyle === 'full'
            ? 'flex-1 px-3.5 sm:min-h-9'
            : 'min-w-11 px-2.5 sm:min-h-9 sm:min-w-9',
          isActive
            ? 'bg-card text-foreground shadow-2xs ring-1 ring-border/70'
            : 'text-muted-foreground hover:text-foreground',
        );

        if (localeHrefBuilder) {
          return (
            <Link
              key={itemLocale}
              href={localeHrefBuilder(itemLocale)}
              aria-current={isActive ? 'true' : undefined}
              aria-label={
                labelStyle === 'short' ? labels[itemLocale].full : undefined
              }
              className={itemClass}
            >
              {itemLabel}
            </Link>
          );
        }

        return (
          <button
            key={itemLocale}
            type="button"
            disabled={!onLocaleChange}
            aria-pressed={isActive}
            aria-label={
              labelStyle === 'short' ? labels[itemLocale].full : undefined
            }
            onClick={() => onLocaleChange?.(itemLocale)}
            className={cn(
              itemClass,
              onLocaleChange ? 'cursor-pointer' : 'cursor-default',
            )}
          >
            {itemLabel}
          </button>
        );
      })}
    </div>
  );
}
