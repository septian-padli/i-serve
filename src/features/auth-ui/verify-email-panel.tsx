'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckCircle2, Link2Off, MailQuestion } from 'lucide-react';
import type { UiLocale } from '@/lib/ui/types';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from '@/components/ui/card';
import { Heading } from '@/components/ui/typography';
import { buttonVariants } from '@/components/ui/button';
import { getAuthCopy } from './auth-copy';
import { ResendVerificationControl } from './resend-verification';
import { classifyAuthLinkToken } from './token-state';

const HEADING_CLASS_NAME =
  'text-balance text-2xl font-bold leading-[1.15] tracking-tight text-card-foreground sm:text-[1.75rem]';

const TOKEN_ERRORS: Record<string, true> = {
  INVALID_TOKEN: true,
  TOKEN_EXPIRED: true,
  USER_NOT_FOUND: true,
  INVALID_USER: true,
};

export interface VerifyEmailPanelProps {
  locale?: UiLocale;
  token?: string | null;
  result?: string | null;
  error?: string | null;
  loginHref: string;
  headingLevel?: 'h1' | 'h2';
  className?: string;
}

function buildConfirmHref(token: string, locale: UiLocale): string {
  const callback = `/verify-email?locale=${locale}&result=success`;
  return `/api/auth/verify-email?token=${encodeURIComponent(token)}&callbackURL=${encodeURIComponent(callback)}`;
}

/**
 * Explicit confirmation page.
 *
 * Rendering this panel never verifies anything: the confirmation is a link the
 * person must select. A prefetch or a GET of this page is inert, which keeps
 * mail scanners from consuming a token.
 */
export function VerifyEmailPanel({
  locale = 'en',
  token,
  result = null,
  error = null,
  loginHref,
  headingLevel = 'h1',
  className,
}: VerifyEmailPanelProps) {
  const copy = getAuthCopy(locale);
  const tokenState = classifyAuthLinkToken(token);
  const tokenValue = token?.trim() ?? '';
  const hasToken = tokenState === 'unverifiable';
  const malformed = tokenState === 'malformed';
  const knownError = error !== null && TOKEN_ERRORS[error] === true;
  // Better Auth appends `error=` to the callback URL we registered, which
  // already carries `result=success`; a failure must always outrank it.
  const succeeded = result === 'success' && !knownError;

  const errorLine =
    error === 'TOKEN_EXPIRED'
      ? copy.verifyEmail.errorExpired
      : error === 'USER_NOT_FOUND'
        ? copy.verifyEmail.errorUserMissing
        : error === 'INVALID_USER'
          ? copy.verifyEmail.errorInvalidUser
          : copy.verifyEmail.errorInvalid;

  let icon = <MailQuestion className="size-5" aria-hidden="true" />;
  if (succeeded) {
    icon = <CheckCircle2 className="size-5" aria-hidden="true" />;
  } else if (!hasToken) {
    icon = <Link2Off className="size-5" aria-hidden="true" />;
  }

  return (
    <Card variant="feature" className={className}>
      <CardHeader className="gap-2">
        <div className="flex size-11 items-center justify-center rounded-xl bg-muted text-foreground">
          {icon}
        </div>
        <Heading as={headingLevel} role="page" className={HEADING_CLASS_NAME}>
          {succeeded
            ? copy.verifyEmail.successTitle
            : hasToken
              ? copy.verifyEmail.tokenTitle
              : malformed
                ? copy.verifyEmail.malformedTitle
                : knownError
                  ? copy.verifyEmail.errorTitle
                  : copy.verifyEmail.missingTitle}
        </Heading>
        <CardDescription className="text-sm leading-relaxed text-muted-foreground">
          {succeeded
            ? copy.verifyEmail.successBody
            : hasToken
              ? copy.verifyEmail.tokenBody
              : malformed
                ? copy.verifyEmail.malformedBody
                : knownError
                  ? copy.verifyEmail.errorBody
                  : copy.verifyEmail.missingBody}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {succeeded ? (
          <Link
            className={buttonVariants({ variant: 'default' })}
            href={loginHref}
          >
            {copy.verifyEmail.signInAction}
          </Link>
        ) : null}

        {hasToken && !succeeded ? (
          <>
            <a
              className={buttonVariants({ variant: 'default' })}
              href={buildConfirmHref(tokenValue, locale)}
            >
              {copy.verifyEmail.confirmAction}
            </a>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {copy.verifyEmail.confirmNote}
            </p>
          </>
        ) : null}

        {!succeeded && !hasToken ? (
          <>
            {knownError ? (
              <p className="text-sm font-medium leading-relaxed text-destructive-subtle-foreground">
                {errorLine}
              </p>
            ) : null}
            <p className="text-sm leading-relaxed text-muted-foreground">
              {copy.verifyEmail.requestNewLinkNote}
            </p>
            <ResendVerificationControl locale={locale} autoFocus />
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
