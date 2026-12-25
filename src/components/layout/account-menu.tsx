'use client';

import * as React from 'react';
import Link from 'next/link';
import { ChevronDown, LogOut, Settings } from 'lucide-react';
import { Popover as PopoverPrimitive } from 'radix-ui';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiIdentity, UiLocale } from '@/lib/ui/types';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/patterns/confirm-dialog';

export interface AccountMenuProps {
  locale: UiLocale;
  identity: UiIdentity;
  onSignOut?: () => void;
  signOutLoading?: boolean;
  settingsHref?: string;
  currentPath?: string;
  className?: string;
}

export function AccountMenu({
  locale,
  identity,
  onSignOut,
  signOutLoading = false,
  settingsHref = '/app/settings',
  currentPath,
  className,
}: AccountMenuProps) {
  const copy = getUiCopy(locale);
  const [open, setOpen] = React.useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = React.useState(false);

  const initial = identity.displayName.trim().charAt(0).toUpperCase();
  const triggerLabel = `${identity.displayName} — ${copy.landmarks.accountControls}`;
  const isSettingsActive = Boolean(
    settingsHref &&
    currentPath &&
    (currentPath === settingsHref ||
      currentPath.startsWith(`${settingsHref}/`)),
  );

  return (
    <>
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
              className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:-rotate-180"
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
                  <p className="truncate text-xs text-muted-foreground">
                    {identity.email}
                  </p>
                ) : null}
              </div>
            </div>

            {settingsHref ? (
              <div className="border-t border-line p-2">
                <Button
                  asChild
                  variant="ghost"
                  className="w-full justify-start gap-2.5 px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground aria-[current=page]:bg-muted aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
                >
                  <Link
                    href={settingsHref}
                    aria-current={isSettingsActive ? 'page' : undefined}
                  >
                    <Settings aria-hidden="true" />
                    <span>{copy.actions.settings}</span>
                  </Link>
                </Button>
              </div>
            ) : null}

            {onSignOut ? (
              <div className="border-t border-line p-2">
                <Button
                  type="button"
                  variant="ghost"
                  loading={signOutLoading}
                  onClick={() => {
                    setOpen(false);
                    setSignOutConfirmOpen(true);
                  }}
                  className="w-full justify-start gap-2.5 px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <LogOut aria-hidden="true" />
                  <span>{copy.actions.signOut}</span>
                </Button>
              </div>
            ) : null}
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      </PopoverPrimitive.Root>

      {onSignOut ? (
        <ConfirmDialog
          open={signOutConfirmOpen}
          onOpenChange={setSignOutConfirmOpen}
          title={copy.actions.signOutConfirmTitle}
          description={copy.actions.signOutConfirmDescription}
          confirmLabel={copy.actions.signOut}
          confirmIcon={<LogOut aria-hidden="true" />}
          variant="destructive"
          loading={signOutLoading}
          locale={locale}
          onConfirm={() => {
            setSignOutConfirmOpen(false);
            onSignOut();
          }}
        />
      ) : null}
    </>
  );
}
