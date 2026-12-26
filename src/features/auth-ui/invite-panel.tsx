'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, Loader2, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import type { UiLocale } from '@/lib/ui/types';
import type { InvitationPreview, Profile } from '@/contracts/dto';
import { profileSchema } from '@/contracts/dto/profile';
import { localeHref } from '@/features/application/locale';
import { publishSessionEnded } from '@/lib/query/cache-sync';
import { formatZonedTimestamp } from '@/features/dashboard/dashboard-shared';
import {
  ApiProblemError,
  createInvitationIdempotencyKey,
  invitationClient,
} from '@/features/identity/invitation-client';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Heading } from '@/components/ui/typography';
import { getAuthCopy } from './auth-copy';
import { AuthUnavailablePanel } from './auth-unavailable-panel';
import { LecturerInvitationForm } from './lecturer-invitation-form';
import type { AuthCapabilityAvailability, AuthSubmitResult } from './types';
import type { AuthLinkTokenState } from './token-state';
import { classifyAuthLinkToken } from './token-state';
import { DEFAULT_TIME_ZONE } from '@/lib/time-zone';

const HEADING_CLASS_NAME =
  'text-balance text-2xl font-bold leading-[1.15] tracking-tight text-card-foreground sm:text-[1.75rem]';

type InvitationView =
  | { kind: 'missing' }
  | { kind: 'malformed' }
  | { kind: 'checking' }
  | { kind: 'invalid' }
  | { kind: 'error'; message: string }
  | { kind: 'signIn'; preview: InvitationPreview }
  | { kind: 'create'; preview: InvitationPreview }
  | { kind: 'ready'; preview: InvitationPreview; profile: Profile }
  | { kind: 'mismatch'; preview: InvitationPreview; profile: Profile }
  | { kind: 'accepting'; preview: InvitationPreview; profile: Profile }
  | { kind: 'created' }
  | { kind: 'accepted' };

interface AcceptFailure {
  message: string;
  /** Server rejected the signed-in account for this invitation. */
  accountMismatch: boolean;
}

interface RegistrationAttempt {
  key: string;
  input: { name: string; password: string };
}

function isInvalidInvitation(error: unknown): boolean {
  if (!(error instanceof ApiProblemError)) return false;
  return (
    error.status === 400 ||
    error.status === 403 ||
    error.status === 404 ||
    error.status === 409 ||
    error.status === 410 ||
    error.status === 422 ||
    error.code === 'INVITATION_INVALID'
  );
}

function problemMessage(error: unknown, fallback: string): string {
  return error instanceof ApiProblemError ? error.message : fallback;
}

/** Terminal states and successful completion drop the continuation cookie. */
function clearInvitationContext(): void {
  void invitationClient.clearContext().catch(() => {
    // A failed cleanup never blocks the flow; the cookie expires on its own.
  });
}

/** The preview sets an HttpOnly cookie, so the raw token can leave the URL. */
function removeTokenFromAddressBar(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('token')) return;
  url.searchParams.delete('token');
  window.history.replaceState(
    window.history.state,
    '',
    `${url.pathname}${url.search}${url.hash}`,
  );
}

function emailsMatch(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function resolveInvitationView(
  preview: InvitationPreview,
  profile: Profile | null,
): InvitationView {
  if (!profile) {
    return preview.onboarding === 'create'
      ? { kind: 'create', preview }
      : { kind: 'signIn', preview };
  }
  return emailsMatch(profile.email, preview.email)
    ? { kind: 'ready', preview, profile }
    : { kind: 'mismatch', preview, profile };
}

/**
 * Reads the public session without the protected-dashboard context. The
 * `public-session` helpers are server-only (they call `next/headers`), so this
 * client panel reads the same server-verified projection from `/api/v1/me`.
 * An unauthenticated visitor simply gets a non-OK response.
 */
async function readPublicSession(): Promise<Profile | null> {
  try {
    const response = await fetch('/api/v1/me', { cache: 'no-store' });
    if (!response.ok) return null;
    return profileSchema.parse(await response.json());
  } catch {
    return null;
  }
}

export interface InvitePanelProps {
  locale?: UiLocale;
  token?: string | null;
  loginHref?: string;
  homeHref?: string;
  headingLevel?: 'h1' | 'h2';
  className?: string;
  /**
   * Google availability as published by the auth page. The raw boolean is also
   * accepted so an older caller keeps working; `capabilities` wins when both
   * are supplied.
   */
  capabilities?: AuthCapabilityAvailability;
  googleOAuthAvailable?: boolean;
  /**
   * Server-driven Google authorization start. The invitation token is never
   * part of this call: the auth page posts an `invite` intent and the server
   * returns a same-origin `/invite` return path, so the HttpOnly continuation
   * cookie is what survives the OAuth round trip.
   */
  onGoogleSignIn?: () => Promise<AuthSubmitResult<never>>;
}

/**
 * Single entry point for Lecturer invitation onboarding. A structurally valid
 * token is previewed (never consumed); without one, the HttpOnly continuation
 * cookie is resumed. The server still enforces the invited email, account
 * eligibility and every consuming request.
 */
export function InvitePanel({
  locale = 'en',
  token = null,
  loginHref = '/login',
  homeHref = '/',
  headingLevel = 'h1',
  className,
  capabilities,
  googleOAuthAvailable = false,
  onGoogleSignIn,
}: InvitePanelProps) {
  const copy = getAuthCopy(locale);
  const tokenState = classifyAuthLinkToken(token);
  const googleAvailable =
    capabilities?.googleOAuthAvailable ?? googleOAuthAvailable;
  const [retryNonce, setRetryNonce] = React.useState(0);
  const [view, setView] = React.useState<InvitationView>({ kind: 'checking' });
  const [acceptFailure, setAcceptFailure] =
    React.useState<AcceptFailure | null>(null);
  const [switchingAccount, setSwitchingAccount] = React.useState(false);
  const [googleError, setGoogleError] = React.useState<string | null>(null);
  const acceptKeyRef = React.useRef<string | null>(null);
  const registrationRef = React.useRef<RegistrationAttempt | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    acceptKeyRef.current = null;
    registrationRef.current = null;

    async function load() {
      setView({ kind: 'checking' });
      setAcceptFailure(null);

      try {
        const preview =
          tokenState === 'unverifiable'
            ? await invitationClient.preview(token?.trim() ?? '')
            : await invitationClient.getContext();
        const profile = await readPublicSession();
        if (cancelled) return;

        if (tokenState === 'unverifiable') {
          removeTokenFromAddressBar();
        }
        setView(resolveInvitationView(preview, profile));
      } catch (error) {
        if (cancelled) return;
        if (isInvalidInvitation(error)) {
          // A terminal failure still removes the bearer token from the address
          // bar; only the opaque continuation cookie (if any) is cleared.
          if (tokenState === 'unverifiable') removeTokenFromAddressBar();
          clearInvitationContext();
          setView(invalidView(tokenState));
          return;
        }
        setView({
          kind: 'error',
          message: problemMessage(error, copy.common.unexpectedError),
        });
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [token, tokenState, retryNonce, copy]);

  const handleRegister = async (input: {
    name: string;
    password: string;
  }): Promise<void> => {
    const previous = registrationRef.current;
    const key =
      previous &&
      previous.input.name === input.name &&
      previous.input.password === input.password
        ? previous.key
        : createInvitationIdempotencyKey();
    registrationRef.current = { key, input };

    const result = await invitationClient.register(input, key);
    clearInvitationContext();
    setView({ kind: 'created' });
    window.location.assign(
      localeHref(result.sessionEstablished ? '/admin' : '/login', locale),
    );
  };

  const handleAccept = async () => {
    if (view.kind !== 'ready' && view.kind !== 'accepting') return;
    const { preview, profile } = view;
    if (!acceptKeyRef.current) {
      acceptKeyRef.current = createInvitationIdempotencyKey();
    }

    setAcceptFailure(null);
    setView({ kind: 'accepting', preview, profile });

    try {
      await invitationClient.accept(acceptKeyRef.current);
      setView({ kind: 'accepted' });
      clearInvitationContext();
      window.location.assign(localeHref('/admin', locale));
    } catch (error) {
      setView({ kind: 'ready', preview, profile });
      setAcceptFailure({
        message: problemMessage(error, copy.common.unexpectedError),
        accountMismatch:
          error instanceof ApiProblemError &&
          (error.status === 403 || error.code === 'PERMISSION_DENIED'),
      });
    }
  };

  const handleSwitchAccount = async () => {
    if (switchingAccount) return;
    setSwitchingAccount(true);
    try {
      await fetch('/api/auth/sign-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
    } catch {
      // Navigate to sign-in regardless; the login page enforces a fresh session.
    }
    publishSessionEnded();
    window.location.assign(loginHref);
  };

  /**
   * Continues the invitation with Google. The invitation token never travels in
   * the OAuth URL; the server-chosen return path is `/invite`, where this panel
   * resumes from the HttpOnly continuation cookie.
   */
  const handleGoogleSignIn = async (): Promise<void> => {
    if (!onGoogleSignIn) return;
    setGoogleError(null);
    const result = await onGoogleSignIn();
    if (result && result.ok === false) {
      setGoogleError(result.error);
    }
  };

  if (view.kind === 'create') {
    return (
      <LecturerInvitationForm
        locale={locale}
        email={view.preview.email}
        expiresAt={view.preview.expiresAt}
        onSubmit={handleRegister}
        loginHref={loginHref}
        homeHref={homeHref}
        headingLevel={headingLevel}
        className={className}
        capabilities={capabilities}
        googleOAuthAvailable={googleAvailable}
        onGoogleSignIn={handleGoogleSignIn}
        googleError={googleError}
      />
    );
  }

  const showRequirements =
    view.kind === 'signIn' ||
    view.kind === 'ready' ||
    view.kind === 'mismatch' ||
    view.kind === 'accepting' ||
    view.kind === 'created' ||
    view.kind === 'accepted';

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

      <CardContent
        aria-busy={view.kind === 'checking' || undefined}
        className="space-y-6 px-5 pb-5 pt-0 sm:px-7 sm:pb-6"
      >
        {view.kind === 'missing' || view.kind === 'malformed' ? (
          <Alert variant="warning" title={copy.invite.invalidTitle}>
            {copy.invite.invalidBody}
          </Alert>
        ) : view.kind === 'checking' ? (
          <Alert variant="info" title={copy.invite.checkingTitle}>
            <span className="inline-flex items-center gap-2">
              <Loader2
                className="size-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              <span>{copy.invite.checkingBody}</span>
            </span>
          </Alert>
        ) : view.kind === 'invalid' ? (
          <Alert variant="warning" title={copy.invite.unavailableTitle}>
            {copy.invite.unavailableBody}
          </Alert>
        ) : view.kind === 'error' ? (
          <div className="space-y-3">
            <Alert variant="destructive" title={copy.invite.errorTitle}>
              {view.message}
            </Alert>
            <Button
              type="button"
              variant="outline"
              onClick={() => setRetryNonce((value) => value + 1)}
            >
              {copy.invite.retryAction}
            </Button>
          </div>
        ) : view.kind === 'signIn' ? (
          <div className="space-y-3">
            <Alert variant="info" title={copy.invite.signInTitle}>
              {copy.invite.signInBody}
            </Alert>
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">
                {copy.invite.invitedEmail(view.preview.email)}
              </p>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {copy.invite.validBody(
                  formatZonedTimestamp(
                    view.preview.expiresAt,
                    locale,
                    DEFAULT_TIME_ZONE,
                  ),
                )}
              </p>
            </div>
            <Button asChild variant="default">
              <Link href={loginHref}>{copy.invite.signInAction}</Link>
            </Button>
            {googleAvailable && onGoogleSignIn ? (
              <div className="space-y-2">
                <AuthUnavailablePanel
                  locale={locale}
                  mode="login"
                  capabilities={{ googleOAuthAvailable: googleAvailable }}
                  onGoogleSignIn={handleGoogleSignIn}
                />
                {googleError ? (
                  <Alert variant="destructive" title={copy.oauth.title}>
                    {googleError}
                  </Alert>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : view.kind === 'created' ? (
          <Alert variant="success" title={copy.invite.createSuccessTitle}>
            {copy.invite.createSuccess}
          </Alert>
        ) : view.kind === 'accepted' ? (
          <Alert variant="success" title={copy.invite.validTitle}>
            {copy.invite.acceptSuccess}
          </Alert>
        ) : view.kind === 'mismatch' ? (
          <div className="space-y-4">
            <Alert variant="warning" title={copy.invite.mismatchTitle}>
              {copy.invite.mismatchBody}
            </Alert>
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">
                {copy.invite.signedInAs(view.profile.email)}
              </p>
              <p className="text-sm font-medium text-foreground">
                {copy.invite.invitedEmail(view.preview.email)}
              </p>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {copy.invite.validBody(
                  formatZonedTimestamp(
                    view.preview.expiresAt,
                    locale,
                    DEFAULT_TIME_ZONE,
                  ),
                )}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              loading={switchingAccount}
              onClick={() => void handleSwitchAccount()}
            >
              {copy.invite.switchAccountAction}
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <Alert variant="success" title={copy.invite.validTitle}>
              {copy.invite.validBody(
                formatZonedTimestamp(
                  view.preview.expiresAt,
                  locale,
                  DEFAULT_TIME_ZONE,
                ),
              )}
            </Alert>
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">
                {copy.invite.signedInAs(view.profile.email)}
              </p>
              <p className="text-sm font-medium text-foreground">
                {copy.invite.invitedEmail(view.preview.email)}
              </p>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {copy.invite.lockedNote}
              </p>
            </div>
            <Button
              type="button"
              loading={view.kind === 'accepting'}
              loadingLabel={copy.invite.acceptingAction}
              onClick={() => void handleAccept()}
            >
              <Check aria-hidden="true" />
              <span>{copy.invite.acceptAction}</span>
            </Button>
            {acceptFailure ? (
              <div className="space-y-3">
                <Alert
                  variant="destructive"
                  title={
                    acceptFailure.accountMismatch
                      ? copy.invite.mismatchTitle
                      : copy.invite.acceptErrorTitle
                  }
                >
                  <p>{acceptFailure.message}</p>
                  {acceptFailure.accountMismatch ? (
                    <p className="mt-2">{copy.invite.mismatchBody}</p>
                  ) : null}
                </Alert>
                {acceptFailure.accountMismatch ? (
                  <Button
                    type="button"
                    variant="outline"
                    loading={switchingAccount}
                    onClick={() => void handleSwitchAccount()}
                  >
                    {copy.invite.switchAccountAction}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        )}

        {showRequirements ? (
          <section className="space-y-3 border-t border-border pt-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <ShieldCheck
                className="size-4 text-secondary"
                aria-hidden="true"
              />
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
                  <span className="leading-relaxed text-foreground">
                    {item}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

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

function invalidView(tokenState: AuthLinkTokenState): InvitationView {
  if (tokenState === 'missing') return { kind: 'missing' };
  if (tokenState === 'malformed') return { kind: 'malformed' };
  return { kind: 'invalid' };
}
