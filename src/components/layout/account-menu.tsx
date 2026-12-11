'use client';

import * as React from 'react';
import { ChevronDown, LogOut } from 'lucide-react';
import { Popover as PopoverPrimitive } from 'radix-ui';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiIdentity, UiLocale } from '@/lib/ui/types';
import { Button } from '@/components/ui/button';
import { LanguageSwitcher } from './language-switcher';

export interface AccountMenuProps {
  locale: UiLocale;
  identity: UiIdentity;
  onLocaleChange?: (nextLocale: UiLocale) => void;
  localeHrefBuilder?: (nextLocale: UiLocale) => string;
  onSignOut?: () => void;
  signOutLoading?: boolean;
  className?: string;
}

export function AccountMenu({
  locale,
  identity,
  onLocaleChange,
  localeHrefBuilder,
  onSignOut,
  signOutLoading = false,
  className,
}: AccountMenuProps) {
  const copy = getUiCopy(locale);
  const [open, setOpen] = React.useState(false);

  const initial = identity.displayName.trim().charAt(0).toUpperCase();
  const triggerLabel = `${identity.displayName} — ${copy.landmarks.accountControls}`;

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label={triggerLabel}
          className={cn(
            'group inline-flex min-h-11 min-w-11 cursor-pointer items-center gap-2.5 rounded-full border border-line bg-card/80 py-1 pl-1.5 pr-3 text-left text-sm font-medium text-foreground transition-colors duration-150',
            'hover:border-line-strong hover:bg-card',
            'data-[state=open]:border-line-strong data-[state=open]:bg-card',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            className,
          )}
        >
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-xs font-semibold text-accent-foreground ring-1 ring-primary/15"
          >
            {initial}
          </span>
          <span className="hidden max-w-40 truncate sm:inline lg:max-w-52">
            {identity.displayName}
          </span>
          <ChevronDown
            aria-hidden="true"
            className="size-4 shrink-0 text-ink-muted transition-transform duration-200 group-data-[state=open]:-rotate-180"
          />
        </button>
      </PopoverPrimitive.Trigger>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          aria-label={copy.landmarks.accountControls}
          align="end"
          sideOffset={8}
          className="z-50 w-[18.5rem] overflow-hidden rounded-lg border border-line bg-card p-0 text-card-foreground shadow-[var(--shadow-raised)] outline-none"
          onClick={(event) => {
            if ((event.target as HTMLElement).closest('a')) {
              setOpen(false);
            }
          }}
        >
          <div className="flex items-center gap-3 border-b border-line px-4 py-3.5">
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-sm font-semibold text-accent-foreground ring-1 ring-primary/15"
            >
              {initial}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold tracking-[-0.01em] text-foreground">
                {identity.displayName}
              </p>
              {identity.email ? (
                <p className="truncate text-xs text-ink-muted">
                  {identity.email}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-2 px-4 py-3.5">
            <p className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-ink-muted">
              {copy.locale.label}
            </p>
            <LanguageSwitcher
              locale={locale}
              onLocaleChange={onLocaleChange}
              localeHrefBuilder={localeHrefBuilder}
              className="flex w-full rounded-full bg-background p-1 [&>*]:flex-1 [&>*]:rounded-full"
            />
          </div>

          {onSignOut ? (
            <div className="border-t border-line p-2">
              <Button
                type="button"
                variant="ghost"
                loading={signOutLoading}
                onClick={onSignOut}
                className="w-full justify-start gap-2.5 rounded-[var(--radius-md)] px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <LogOut aria-hidden="true" />
                <span>{copy.actions.signOut}</span>
              </Button>
            </div>
          ) : null}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
