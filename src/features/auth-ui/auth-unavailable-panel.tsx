'use client';

import * as React from 'react';
import type { UiLocale } from '@/lib/ui/types';
import { GoogleMark } from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { getAuthCopy } from './auth-copy';
import type { AuthCapabilityAvailability, AuthSubmitResult } from './types';

export interface AuthUnavailablePanelProps {
  locale: UiLocale;
  mode?: 'login' | 'register';
  capabilities?: AuthCapabilityAvailability;
  onGoogleSignIn?: () => Promise<AuthSubmitResult<never>>;
  forgotPasswordHref?: string;
  inviteHref?: string;
  disabled?: boolean;
}

/**
 * Secondary Google sign-in option. Renders a standard Google button and keeps
 * it honestly disabled with a short explanation until OAuth is configured.
 */
export function AuthUnavailablePanel({
  locale,
  capabilities,
  onGoogleSignIn,
  disabled = false,
}: AuthUnavailablePanelProps) {
  const copy = getAuthCopy(locale);
  const googleAvailable = Boolean(
    capabilities?.googleOAuthAvailable && onGoogleSignIn,
  );
  const [googlePending, setGooglePending] = React.useState(false);
  const [googleError, setGoogleError] = React.useState<string | null>(null);
  const googleNoteId = React.useId();

  const handleGoogleClick = async () => {
    if (!googleAvailable || !onGoogleSignIn || googlePending || disabled) {
      return;
    }
    setGooglePending(true);
    setGoogleError(null);
    try {
      // A failed start returns a localized message; a successful start
      // navigates away, so only the failure path renders here.
      const result = await onGoogleSignIn();
      if (result && !result.ok) {
        setGoogleError(result.error);
      }
    } catch {
      setGoogleError(copy.oauth.startFailed);
    } finally {
      setGooglePending(false);
    }
  };

  return (
    <section
      aria-label={copy.common.unavailableSectionTitle}
      className="space-y-4 lg:space-y-3"
    >
      <div className="flex items-center gap-3">
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
        <span className="text-xs font-medium text-muted-foreground">
          {copy.common.orDivider}
        </span>
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
      </div>

      {googleAvailable ? (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="w-full bg-card text-foreground hover:bg-muted/60"
          disabled={disabled}
          loading={googlePending}
          onClick={handleGoogleClick}
        >
          <GoogleMark />
          <span>{copy.common.googleAction}</span>
        </Button>
      ) : (
        <div className="space-y-2">
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled
            aria-describedby={googleNoteId}
            className="w-full bg-card text-foreground"
          >
            <GoogleMark />
            <span>{copy.common.googleAction}</span>
          </Button>
          <p
            id={googleNoteId}
            className="text-center text-xs leading-relaxed text-muted-foreground"
          >
            {copy.common.googleUnavailableNote}
          </p>
        </div>
      )}

      {googleError ? (
        <div className="scroll-mt-6" tabIndex={-1}>
          <Alert variant="destructive">{googleError}</Alert>
        </div>
      ) : null}
    </section>
  );
}
