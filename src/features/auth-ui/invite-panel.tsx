import { Heading } from '@/components/ui/typography';
import Link from 'next/link';
import { ArrowLeft, Check, MailWarning, ShieldAlert } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import type { UiLocale } from '@/lib/ui/types';
import { Alert } from '@/components/ui/alert';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { getAuthCopy } from './auth-copy';
import { classifyAuthLinkToken } from './token-state';

const HEADING_CLASS_NAME =
  'text-balance text-2xl font-bold leading-[1.15] tracking-tight text-card-foreground sm:text-[1.75rem]';

export interface InvitePanelProps {
  locale?: UiLocale;
  token?: string | null;
  loginHref?: string;
  homeHref?: string;
  headingLevel?: 'h1' | 'h2';
  className?: string;
}

/**
 * Honest invitation gate. No preview, acceptance or role-grant request is made;
 * the foundation cannot verify or consume an invitation token.
 */
export function InvitePanel({
  locale = 'en',
  token = null,
  loginHref = '/login',
  homeHref = '/',
  headingLevel = 'h1',
  className,
}: InvitePanelProps) {
  const copy = getAuthCopy(locale);
  const tokenState = classifyAuthLinkToken(token);
  const invalid = tokenState !== 'unverifiable';
  const stateTitle = invalid
    ? copy.invite.invalidTitle
    : copy.invite.unavailableTitle;
  const stateBody = invalid
    ? copy.invite.invalidBody
    : copy.invite.unavailableBody;
  const StateIcon = invalid ? MailWarning : ShieldAlert;

  return (
    <Card
      className={cn(
        'w-full rounded-2xl border-border bg-card shadow-none',
        className,
      )}
    >
      <CardHeader className="gap-2 p-5 sm:p-7">
        {headingLevel === 'h1' ? (
          <Heading as="h1" role="page" className={HEADING_CLASS_NAME}>
            {copy.invite.title}
          </Heading>
        ) : (
          <CardTitle className={HEADING_CLASS_NAME}>
            {copy.invite.title}
          </CardTitle>
        )}
        <CardDescription className="text-pretty text-base leading-relaxed">
          {copy.invite.description}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6 px-5 pb-5 pt-0 sm:px-7 sm:pb-6">
        <Alert variant="warning" title={stateTitle}>
          {stateBody}
        </Alert>

        <section className="space-y-3 border-t border-border pt-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <StateIcon className="size-4 text-secondary" aria-hidden="true" />
            <span>{copy.invite.previewTitle}</span>
          </h2>
          <ol className="space-y-2.5">
            {copy.invite.previewItems.map((item, index) => (
              <li key={item} className="flex items-start gap-2.5 text-sm">
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-sm bg-muted text-xs font-semibold text-foreground"
                >
                  {index + 1}
                </span>
                <span className="leading-relaxed text-foreground">{item}</span>
              </li>
            ))}
          </ol>
        </section>

        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <Check
            className="mt-0.5 size-4 shrink-0 text-primary"
            aria-hidden="true"
          />
          <span>{copy.invite.gateNote}</span>
        </p>
      </CardContent>

      <CardFooter className="justify-between gap-x-4 gap-y-1 border-t-0 px-5 pb-5 pt-0 sm:px-7 sm:pb-7">
        <Link
          href={loginHref}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>{copy.invite.returnToLogin}</span>
        </Link>
        <Link
          href={homeHref}
          className="inline-flex min-h-11 items-center text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {copy.invite.returnHome}
        </Link>
      </CardFooter>
    </Card>
  );
}
