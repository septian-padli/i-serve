'use client';

import * as React from 'react';
import type { UiLocale } from '@/lib/ui/types';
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

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 shrink-0">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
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
      className="space-y-4"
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
