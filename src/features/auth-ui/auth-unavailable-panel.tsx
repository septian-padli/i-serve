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
  const resetAvailable = Boolean(
    capabilities?.passwordResetAvailable && forgotPasswordHref,
  );
  const inviteAvailable = Boolean(
    capabilities?.lecturerInviteAvailable && inviteHref,
  );
  const [googlePending, setGooglePending] = React.useState(false);
  const googleNoteId = React.useId();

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
      className="space-y-3 rounded-md border border-border bg-muted/60 p-3.5 text-sm"
    >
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
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                disabled
                aria-describedby={googleNoteId}
                className="flex-1 justify-between"
              >
                <span>{copy.common.googleAction}</span>
                <Badge variant="neutral">{copy.common.unavailableBadge}</Badge>
              </Button>
            </div>
            <p
              id={googleNoteId}
              className="text-xs leading-relaxed text-muted-foreground"
            >
              {copy.common.googleUnavailableNote}
            </p>
          </div>
        )}
      </div>

      {/* Password recovery (login) */}
      {mode === 'login' ? (
        resetAvailable && forgotPasswordHref ? (
          <div>
            <Link
              href={forgotPasswordHref}
              className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {copy.common.passwordResetAction}
            </Link>
          </div>
        ) : (
          <div className="space-y-1 border-t border-border pt-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">
                {copy.common.passwordResetAction}
              </span>
              <Badge variant="neutral">{copy.common.unavailableBadge}</Badge>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {copy.common.passwordResetUnavailableNote}
            </p>
          </div>
        )
      ) : null}

      {/* Lecturer invitation notice */}
      {inviteAvailable && inviteHref ? (
        <div className="border-t border-border pt-2.5">
          <Link
            href={inviteHref}
            className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {copy.common.lecturerInviteLabel}
          </Link>
        </div>
      ) : (
        <div className="space-y-1 border-t border-border pt-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">
              {copy.common.lecturerInviteLabel}
            </span>
            <Badge variant="neutral">{copy.common.unavailableBadge}</Badge>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {copy.common.lecturerInviteUnavailableNote}
          </p>
        </div>
      )}
    </section>
  );
}
