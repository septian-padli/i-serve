'use client';

import * as React from 'react';
import { MailWarning } from 'lucide-react';
import type { UiLocale } from '@/lib/ui/types';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from '@/components/ui/card';
import { Heading } from '@/components/ui/typography';
import { publishSessionEnded } from '@/lib/query/cache-sync';
import { getAuthCopy } from './auth-copy';
import { ResendVerificationControl } from './resend-verification';

const HEADING_CLASS_NAME =
  'text-balance text-2xl font-bold leading-[1.15] tracking-tight text-card-foreground sm:text-[1.75rem]';

export interface VerificationRequiredPanelProps {
  locale?: UiLocale;
  email?: string;
  loginHref: string;
  headingLevel?: 'h1' | 'h2';
  className?: string;
}

/**
 * Sign-in result for an unverified account.
 *
 * Offers a resend and a sign-out so a legacy unverified session is never a dead
 * end; it never claims the credentials were wrong.
 */
export function VerificationRequiredPanel({
  locale = 'en',
  email,
  loginHref,
  headingLevel = 'h1',
  className,
}: VerificationRequiredPanelProps) {
  const copy = getAuthCopy(locale);
  const [signOutFailed, setSignOutFailed] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);

  async function signOut(): Promise<void> {
    setSigningOut(true);
    setSignOutFailed(false);
    try {
      const response = await fetch('/api/auth/sign-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!response.ok) {
        setSignOutFailed(true);
        return;
      }
      publishSessionEnded();
      window.location.assign(loginHref);
    } catch {
      setSignOutFailed(true);
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <Card variant="feature" className={className}>
      <CardHeader className="gap-2">
        <div className="flex size-11 items-center justify-center rounded-xl bg-muted text-foreground">
          <MailWarning className="size-5" aria-hidden="true" />
        </div>
        <span className="w-fit rounded-full border border-border bg-muted px-3 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {copy.verificationRequired.badge}
        </span>
        <Heading as={headingLevel} role="page" className={HEADING_CLASS_NAME}>
          {copy.verificationRequired.title}
        </Heading>
        <CardDescription className="text-sm leading-relaxed text-muted-foreground">
          {copy.verificationRequired.description}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-sm leading-relaxed text-muted-foreground">
          {copy.verificationRequired.resendHint}
        </p>
        <ResendVerificationControl locale={locale} email={email} />
        {signOutFailed ? (
          <Alert variant="destructive">
            {copy.verificationRequired.signOutFailure}
          </Alert>
        ) : null}
        <Button
          type="button"
          variant="outline"
          onClick={signOut}
          disabled={signingOut}
        >
          {copy.verificationRequired.signOutAction}
        </Button>
      </CardContent>
    </Card>
  );
}
