import Link from 'next/link';
import { ArrowLeft, Check, MailWarning, ShieldAlert } from 'lucide-react';
import type { UiLocale } from '@/lib/ui/types';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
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
    <Card className={className}>
      <CardHeader className="space-y-2">
        <div>
          <Badge variant="secondary">{copy.common.lecturerInviteLabel}</Badge>
        </div>
        {headingLevel === 'h1' ? (
          <h1 className="text-2xl font-bold tracking-tight text-card-foreground">
            {copy.invite.title}
          </h1>
        ) : (
          <CardTitle className="text-2xl font-bold tracking-tight">
            {copy.invite.title}
          </CardTitle>
        )}
        <CardDescription className="leading-relaxed">
          {copy.invite.description}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <Alert variant="warning" title={stateTitle}>
          {stateBody}
        </Alert>

        <section className="rounded-md border border-border bg-muted/40 p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <StateIcon className="size-4 text-secondary" aria-hidden="true" />
            <span>{copy.invite.previewTitle}</span>
          </h2>
          <ol className="mt-3 space-y-2.5">
            {copy.invite.previewItems.map((item, index) => (
              <li key={item} className="flex items-start gap-2.5 text-sm">
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-sm bg-card text-xs font-semibold text-secondary"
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

      <CardFooter className="justify-between gap-2">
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
