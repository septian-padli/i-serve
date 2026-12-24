'use client';

import * as React from 'react';
import { Heading } from '@/components/ui/typography';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { MailCheck, ServerOff, ShieldX } from 'lucide-react';
import type { UiLocale } from '@/lib/ui/types';
import { getUiCopy } from '@/lib/ui/i18n';
import type { ProblemCode } from '@/contracts/dto';
import type { Role } from '@/infrastructure/auth/guard';
import { Alert } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { getAuthCopy } from '@/features/auth-ui/auth-copy';
import { ResendVerificationControl } from '@/features/auth-ui/resend-verification';
import { DocumentLanguage } from './document-language';
import { localeHref, resolveLocale } from './locale';
import { WORKSPACE_PATH } from './workspace';
import { SkipLink } from '@/components/layout/skip-link';
import { publishSessionEnded } from '@/lib/query/cache-sync';

export function ProtectedAccessDenied({
  locale: fallbackLocale,
  status,
  actualRole,
  code,
}: {
  /**
   * Server-known locale. The URL locale (`?locale=id`) is the same EN/ID switch
   * the protected shell uses, so it wins here too and keeps a denial localized
   * even when the profile has no persisted preferred locale.
   */
  locale: UiLocale;
  status: 401 | 403 | 503;
  actualRole?: Role;
  /** Canonical identity failure code, when the server knows it. */
  code?: ProblemCode;
}) {
  const search = useSearchParams();
  const locale = resolveLocale(
    search.get('locale') ?? undefined,
    fallbackLocale,
  );
  const copy = getUiCopy(locale);
  const authCopy = getAuthCopy(locale);
  const [signOutFailed, setSignOutFailed] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);
  const verificationRequired = code === 'EMAIL_NOT_VERIFIED';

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
      window.location.assign(localeHref('/login', locale));
    } catch {
      setSignOutFailed(true);
    } finally {
      setSigningOut(false);
    }
  }

  if (verificationRequired) {
    return (
      <>
        <SkipLink label={copy.actions.skipToContent} />
        <main
          id="main-content"
          lang={locale}
          className="application-surface mx-auto my-12 flex w-[calc(100%-2rem)] max-w-lg flex-col items-start gap-4 rounded-3xl border border-border bg-card p-6 text-foreground sm:my-16 sm:p-8"
        >
          <DocumentLanguage locale={locale} />
          <div className="flex size-11 items-center justify-center rounded-xl bg-muted text-foreground">
            <MailCheck className="size-5" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              {authCopy.verificationRequired.badge}
            </p>
            <Heading
              as="h1"
              role="page"
              className="text-2xl font-semibold tracking-tight"
            >
              {authCopy.verificationRequired.title}
            </Heading>
            <p className="max-w-prose text-sm leading-relaxed text-muted-foreground sm:text-base">
              {authCopy.verificationRequired.description}
            </p>
            <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
              {authCopy.verificationRequired.resendHint}
            </p>
          </div>
          <ResendVerificationControl locale={locale} className="w-full" />
          {signOutFailed ? (
            <Alert variant="destructive">
              {authCopy.verificationRequired.signOutFailure}
            </Alert>
          ) : null}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={signOut}
              disabled={signingOut}
            >
              {authCopy.verificationRequired.signOutAction}
            </Button>
            <Link
              className={buttonVariants({ variant: 'ghost' })}
              href={localeHref('/login', locale)}
            >
              {authCopy.verifyEmail.signInAction}
            </Link>
          </div>
        </main>
      </>
    );
  }

  const unavailable = status === 503;
  const workspaceHref =
    status === 403 && actualRole
      ? localeHref(WORKSPACE_PATH[actualRole], locale)
      : null;

  return (
    <>
      <SkipLink label={copy.actions.skipToContent} />
      <main
        id="main-content"
        lang={locale}
        className="application-surface mx-auto my-12 flex w-[calc(100%-2rem)] max-w-lg flex-col items-start gap-4 rounded-3xl border border-border bg-card p-6 text-foreground sm:my-16 sm:p-8"
      >
        <DocumentLanguage locale={locale} />
        <div className="flex size-11 items-center justify-center rounded-xl bg-muted text-foreground">
          {unavailable ? (
            <ServerOff className="size-5" aria-hidden="true" />
          ) : (
            <ShieldX className="size-5" aria-hidden="true" />
          )}
        </div>
        <div className="space-y-2">
          <Heading
            as="h1"
            role="page"
            className="text-2xl font-semibold tracking-tight"
          >
            {locale === 'id'
              ? unavailable
                ? 'Layanan belum tersedia'
                : 'Akses ditolak'
              : unavailable
                ? 'Service unavailable'
                : 'Access denied'}
          </Heading>
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground sm:text-base">
            {locale === 'id'
              ? unavailable
                ? 'Tidak dapat memeriksa sesi. Coba lagi nanti.'
                : 'Akun Anda tidak memiliki akses ke halaman ini.'
              : unavailable
                ? 'Unable to check your session. Try again later.'
                : 'Your account does not have access to this page.'}
          </p>
        </div>
        {signOutFailed ? (
          <Alert variant="destructive">
            {authCopy.verificationRequired.signOutFailure}
          </Alert>
        ) : null}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          {workspaceHref ? (
            <Link
              className={buttonVariants({ variant: 'default' })}
              href={workspaceHref}
            >
              {locale === 'id'
                ? 'Kembali ke ruang kerja'
                : 'Return to workspace'}
            </Link>
          ) : null}
          <Link
            className={buttonVariants({
              variant: workspaceHref ? 'outline' : 'default',
            })}
            href={localeHref('/login', locale)}
          >
            {locale === 'id' ? 'Kembali ke halaman masuk' : 'Return to sign in'}
          </Link>
          {status === 403 ? (
            <Button
              type="button"
              variant="outline"
              onClick={signOut}
              disabled={signingOut}
            >
              {authCopy.verificationRequired.signOutAction}
            </Button>
          ) : null}
        </div>
      </main>
    </>
  );
}
