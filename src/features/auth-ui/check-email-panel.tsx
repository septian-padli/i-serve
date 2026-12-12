'use client';

import * as React from 'react';
import Link from 'next/link';
import type { UiLocale } from '@/lib/ui/types';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from '@/components/ui/card';
import { Heading } from '@/components/ui/typography';
import { getAuthCopy } from './auth-copy';
import { ResendVerificationControl } from './resend-verification';

const HEADING_CLASS_NAME =
  'text-balance text-2xl font-bold leading-[1.15] tracking-tight text-card-foreground sm:text-[1.75rem]';

export interface CheckEmailPanelProps {
  locale?: UiLocale;
  email: string;
  loginHref: string;
  headingLevel?: 'h1' | 'h2';
  className?: string;
}

/** Post-registration state: the account exists but the email is unverified. */
export function CheckEmailPanel({
  locale = 'en',
  email,
  loginHref,
  headingLevel = 'h1',
  className,
}: CheckEmailPanelProps) {
  const copy = getAuthCopy(locale);

  return (
    <Card variant="feature" className={className}>
      <CardHeader className="gap-2">
        <span className="w-fit rounded-full border border-border bg-muted px-3 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {copy.checkEmail.badge}
        </span>
        <Heading as={headingLevel} role="page" className={HEADING_CLASS_NAME}>
          {copy.checkEmail.title}
        </Heading>
        <CardDescription className="text-sm leading-relaxed text-muted-foreground">
          {copy.checkEmail.description}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <p className="text-sm font-semibold text-card-foreground">
            {copy.checkEmail.nextStepsTitle}
          </p>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
            {copy.checkEmail.nextSteps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
        <div className="rounded-[var(--radius-md)] border border-border bg-muted p-4 text-sm leading-relaxed text-muted-foreground">
          <p>{copy.checkEmail.expiryNote}</p>
          <p className="mt-2">{copy.checkEmail.wrongEmailNote}</p>
        </div>
        <ResendVerificationControl locale={locale} email={email} />
        <p className="text-sm text-muted-foreground">
          <Link
            className="font-semibold text-primary underline-offset-4 hover:underline"
            href={loginHref}
          >
            {copy.checkEmail.signInAction}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
