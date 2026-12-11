'use client';

import * as React from 'react';
import Link from 'next/link';
import type { UiLocale } from '@/lib/ui/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getAuthCopy } from './auth-copy';
import type { AuthCapabilityAvailability, AuthSubmitResult } from './types';

export interface AuthUnavailablePanelProps {
  locale: UiLocale;
  mode: 'login' | 'register';
  capabilities?: AuthCapabilityAvailability;
  onGoogleSignIn?: () => Promise<AuthSubmitResult<never>>;
  forgotPasswordHref?: string;
  inviteHref?: string;
  disabled?: boolean;
}

/**
 * Secondary access options. Google, email recovery and invitation acceptance
 * are unavailable in this foundation. Links to the honest explanation pages
 * remain reachable instead of pretending the operations exist.
 */
export function AuthUnavailablePanel({
  locale,
  mode,
  capabilities,
  onGoogleSignIn,
  forgotPasswordHref,
  inviteHref,
  disabled = false,
}: AuthUnavailablePanelProps) {
  const copy = getAuthCopy(locale);
  const googleAvailable = Boolean(
    capabilities?.googleOAuthAvailable && onGoogleSignIn,
  );
  const resetAvailable = Boolean(capabilities?.passwordResetAvailable);
  const inviteAvailable = Boolean(capabilities?.lecturerInviteAvailable);
  const [googlePending, setGooglePending] = React.useState(false);
  const googleNoteId = React.useId();
  const resetNoteId = React.useId();
  const inviteNoteId = React.useId();

  const handleGoogleClick = async () => {
    if (!googleAvailable || !onGoogleSignIn || googlePending || disabled) {
      return;
    }
    setGooglePending(true);
    try {
      await onGoogleSignIn();
    } finally {
      setGooglePending(false);
    }
  };

  return (
    <section
      aria-label={copy.common.unavailableSectionTitle}
      className="space-y-4 border-t border-border pt-5"
    >
      <h2 className="text-sm font-semibold text-foreground">
        {copy.common.otherOptionsTitle}
      </h2>

      {/* Google OAuth */}
      <div className="space-y-1.5">
        {googleAvailable ? (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={disabled}
            loading={googlePending}
            onClick={handleGoogleClick}
          >
            {copy.common.googleAction}
          </Button>
        ) : (
          <>
            <Button
              type="button"
              variant="outline"
              disabled
              aria-describedby={googleNoteId}
              className="h-auto min-h-11 w-full flex-wrap justify-between gap-2 whitespace-normal py-2 text-left"
            >
              <span>{copy.common.googleAction}</span>
              <Badge variant="neutral">{copy.common.unavailableBadge}</Badge>
            </Button>
            <p
              id={googleNoteId}
              className="text-sm leading-relaxed text-muted-foreground"
            >
              {copy.common.googleUnavailableNote}
            </p>
          </>
        )}
      </div>

      {/* Password recovery (login only) */}
      {mode === 'login' ? (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {forgotPasswordHref ? (
              <Link
                href={forgotPasswordHref}
                aria-describedby={resetAvailable ? undefined : resetNoteId}
                className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {copy.common.passwordResetAction}
              </Link>
            ) : (
              <span className="text-sm font-medium text-foreground">
                {copy.common.passwordResetAction}
              </span>
            )}
            {resetAvailable ? null : (
              <Badge variant="neutral">{copy.common.unavailableBadge}</Badge>
            )}
          </div>
          {resetAvailable ? null : (
            <p
              id={resetNoteId}
              className="text-sm leading-relaxed text-muted-foreground"
            >
              {copy.common.passwordResetUnavailableNote}
            </p>
          )}
        </div>
      ) : null}

      {/* Lecturer invitation */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {inviteHref ? (
            <Link
              href={inviteHref}
              aria-describedby={inviteAvailable ? undefined : inviteNoteId}
              className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {copy.common.lecturerInviteLabel}
            </Link>
          ) : (
            <span className="text-sm font-medium text-foreground">
              {copy.common.lecturerInviteLabel}
            </span>
          )}
          {inviteAvailable ? null : (
            <Badge variant="neutral">{copy.common.unavailableBadge}</Badge>
          )}
        </div>
        {inviteAvailable ? null : (
          <p
            id={inviteNoteId}
            className="text-sm leading-relaxed text-muted-foreground"
          >
            {copy.common.lecturerInviteUnavailableNote}
          </p>
        )}
      </div>
    </section>
  );
}
