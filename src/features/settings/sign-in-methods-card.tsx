'use client';

import * as React from 'react';
import { KeyRound } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Heading, Text } from '@/components/ui/typography';
import { SectionCard } from '@/components/patterns';
import type { UiLocale } from '@/lib/ui/types';
import type { SignInMethods } from '@/contracts/dto/sign-in-methods';
import { getSharedSettingsCopy, type SignInMethodsCopy } from './settings-copy';
import { ApiProblemError, signInMethodsClient } from './sign-in-methods-client';

const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 128;

type PendingAction = 'load' | 'link' | 'disconnect' | 'setPassword' | 'reauth';

function formatLinkedDate(isoTimestamp: string, locale: UiLocale): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp;
  return new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

function copyForProblem(error: unknown, copy: SignInMethodsCopy): string {
  if (!(error instanceof ApiProblemError)) return copy.errorGeneric;
  switch (error.code) {
    case 'UNAUTHENTICATED':
      return copy.errorUnauthenticated;
    case 'EMAIL_NOT_VERIFIED':
      return copy.errorEmailNotVerified;
    case 'ACCOUNT_INACTIVE':
      return copy.errorAccountInactive;
    case 'PERMISSION_DENIED':
      return copy.errorPermissionDenied;
    case 'PROVIDER_UNAVAILABLE':
      return copy.errorProviderUnavailable;
    case 'VALIDATION_FAILED':
      return copy.errorValidation;
    case 'PRECONDITION_REQUIRED':
      return copy.errorPreconditionRequired;
    case 'INVALID_TRANSITION':
      return copy.errorInvalidTransition;
    case 'RATE_LIMITED':
      return copy.errorRateLimited;
    default:
      return copy.errorGeneric;
  }
}

// Stable callbacks for `useSyncExternalStore`: inline arrows would resubscribe
// on every render, and the server snapshot must not read `window`.
function subscribeToNothing(): () => void {
  return () => {};
}
function readLinkRecovery(): boolean {
  return new URLSearchParams(window.location.search).get('link') === 'failed';
}
function readLinkRecoveryOnServer(): boolean {
  return false;
}
export interface SignInMethodsCardProps {
  locale: UiLocale;
  className?: string;
  /**
   * Lifts the fetched state to the surrounding settings page so it can gate
   * its own password controls (e.g. hide Change password for Google-only
   * accounts) without a second fetch.
   */
  onMethodsChange?: (methods: SignInMethods | null) => void;
}

/**
 * Shared "Sign-in methods" section for Student and Lecturer settings.
 *
 * Always reads the live `GET /api/v1/account/sign-in-methods` state; never
 * infers a provider from the account email or avatar.
 */
export function SignInMethodsCard({
  locale,
  className,
  onMethodsChange,
}: SignInMethodsCardProps) {
  const copy = getSharedSettingsCopy(locale).signInMethods;
  const [methods, setMethods] = React.useState<SignInMethods | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState<PendingAction | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const linkRecovery = React.useSyncExternalStore(
    subscribeToNothing,
    readLinkRecovery,
    readLinkRecoveryOnServer,
  );
  const [needsReauth, setNeedsReauth] = React.useState(false);

  const [linkPassword, setLinkPassword] = React.useState('');
  const [linkPasswordError, setLinkPasswordError] = React.useState<
    string | null
  >(null);

  const [disconnectPassword, setDisconnectPassword] = React.useState('');
  const [disconnectPasswordError, setDisconnectPasswordError] = React.useState<
    string | null
  >(null);

  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [passwordError, setPasswordError] = React.useState<string | null>(null);

  const fieldIdBase = React.useId();

  const load = React.useCallback(async () => {
    setPending('load');
    setLoadError(null);
    try {
      const data = await signInMethodsClient.get();
      setMethods(data);
    } catch (error) {
      setLoadError(copyForProblem(error, copy));
    } finally {
      setPending(null);
    }
  }, [copy]);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  React.useEffect(() => {
    onMethodsChange?.(methods);
  }, [methods, onMethodsChange]);

  /**
   * A guided link that could not start lands here with `link=failed`. The
   * marker stays in the URL for this visit so the notice survives the card's
   * own re-renders while the methods request settles; the next navigation
   * leaves it behind.
   */
  const isPending = pending !== null;

  function resetFeedback() {
    setActionError(null);
    setStatusMessage(null);
    setNeedsReauth(false);
  }

  async function handleConnectGoogle(event: React.FormEvent) {
    event.preventDefault();
    if (!methods) return;
    if (methods.hasPassword && linkPassword.trim().length === 0) {
      setLinkPasswordError(copy.linkPasswordRequired);
      return;
    }
    resetFeedback();
    setLinkPasswordError(null);
    setPending('link');
    try {
      const result = await signInMethodsClient.linkGoogle(
        methods.hasPassword ? linkPassword : undefined,
      );
      window.location.assign(result.url);
    } catch (error) {
      setActionError(copyForProblem(error, copy));
      setPending(null);
    }
  }

  async function handleDisconnectGoogle(event: React.FormEvent) {
    event.preventDefault();
    if (!methods || !methods.canDisconnectGoogle) return;
    if (disconnectPassword.trim().length === 0) {
      setDisconnectPasswordError(copy.disconnectPasswordRequired);
      return;
    }
    resetFeedback();
    setDisconnectPasswordError(null);
    setPending('disconnect');
    try {
      const next =
        await signInMethodsClient.disconnectGoogle(disconnectPassword);
      setMethods(next);
      setDisconnectPassword('');
      setStatusMessage(copy.disconnectSuccess);
    } catch (error) {
      setActionError(copyForProblem(error, copy));
    } finally {
      setPending(null);
    }
  }

  async function handleSetPassword(event: React.FormEvent) {
    event.preventDefault();
    if (newPassword.length < PASSWORD_MIN_LENGTH) {
      setPasswordError(copy.setPasswordMinLength);
      return;
    }
    if (newPassword.length > PASSWORD_MAX_LENGTH) {
      setPasswordError(copy.setPasswordMaxLength);
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError(copy.setPasswordMismatch);
      return;
    }
    resetFeedback();
    setPasswordError(null);
    setPending('setPassword');
    try {
      const next = await signInMethodsClient.setPassword({
        newPassword,
        confirmPassword,
      });
      setMethods(next);
      setNewPassword('');
      setConfirmPassword('');
      setStatusMessage(copy.setPasswordSuccess);
    } catch (error) {
      if (
        error instanceof ApiProblemError &&
        (error.status === 428 || error.code === 'PRECONDITION_REQUIRED')
      ) {
        setNeedsReauth(true);
        setActionError(copy.reauthRequiredBody);
      } else {
        setActionError(copyForProblem(error, copy));
      }
    } finally {
      setPending(null);
    }
  }

  async function handleReauthGoogle() {
    resetFeedback();
    setPending('reauth');
    try {
      const result = await signInMethodsClient.reauthGoogle(locale);
      window.location.assign(result.url);
    } catch (error) {
      setActionError(copyForProblem(error, copy));
      setPending(null);
    }
  }

  const google = methods?.google ?? null;
  const googleConnected = Boolean(google?.connected);

  return (
    <SectionCard
      title={copy.title}
      description={copy.description}
      className={className}
      actions={<KeyRound className="size-5 text-primary" aria-hidden="true" />}
    >
      <div className="space-y-5">
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          aria-label={copy.statusRegionLabel}
          className="sr-only"
        >
          {isPending ? copy.pendingLabel : (statusMessage ?? '')}
        </div>

        {!methods && !loadError ? (
          <p
            aria-busy="true"
            className="text-sm leading-relaxed text-muted-foreground"
          >
            {copy.loadingLabel}
          </p>
        ) : null}

        {loadError && !methods ? (
          <div className="space-y-3">
            <Alert variant="destructive" title={copy.loadErrorTitle}>
              {loadError}
            </Alert>
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={pending === 'load'}
              onClick={() => void load()}
            >
              {copy.retryAction}
            </Button>
          </div>
        ) : null}
        {linkRecovery && methods ? (
          <Alert variant="warning" title={copy.linkRecoveryTitle}>
            {copy.linkRecoveryBody}
          </Alert>
        ) : null}

        {methods ? (
          <>
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <Heading as="h3" role="card">
                    {copy.passwordMethodTitle}
                  </Heading>
                  <Text role="supporting">
                    {methods.hasPassword
                      ? copy.passwordMethodSetDescription
                      : copy.passwordMethodMissingDescription}
                  </Text>
                </div>
                <Badge
                  variant={methods.hasPassword ? 'success' : 'neutral'}
                  className="shrink-0"
                >
                  {methods.hasPassword
                    ? copy.passwordMethodSetBadge
                    : copy.passwordMethodMissingBadge}
                </Badge>
              </div>

              <div className="flex flex-wrap items-start justify-between gap-3 border-t border-border pt-4">
                <div className="min-w-0 space-y-0.5">
                  <Heading as="h3" role="card">
                    {copy.googleMethodTitle}
                  </Heading>
                  <Text role="supporting">
                    {googleConnected && google
                      ? google.linkedAt
                        ? copy.googleConnectedDescription(
                            google.email ?? '',
                            formatLinkedDate(google.linkedAt, locale),
                          )
                        : copy.googleConnectedNoDateDescription(
                            google.email ?? '',
                          )
                      : copy.googleMissingDescription}
                  </Text>
                </div>
                <Badge
                  variant={googleConnected ? 'success' : 'neutral'}
                  className="shrink-0"
                >
                  {googleConnected
                    ? copy.googleConnectedBadge
                    : copy.googleMissingBadge}
                </Badge>
              </div>
            </div>

            {!googleConnected ? (
              <form
                onSubmit={(event) => void handleConnectGoogle(event)}
                noValidate
                className="space-y-3 rounded-xl border border-border p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Heading as="h3" role="card">
                    {copy.connectAction}
                  </Heading>
                  <Badge variant="neutral" className="shrink-0">
                    {copy.googleMissingBadge}
                  </Badge>
                </div>

                {methods.reauth.method === 'password' ? (
                  <FormField
                    id={`${fieldIdBase}-link-password`}
                    label={copy.linkPasswordLabel}
                    description={copy.linkPasswordDescription}
                    required={methods.hasPassword}
                    error={linkPasswordError}
                  >
                    {(fieldProps) => (
                      <Input
                        {...fieldProps}
                        type="password"
                        autoComplete="current-password"
                        disabled={isPending}
                        value={linkPassword}
                        onChange={(event) => {
                          setLinkPassword(event.target.value);
                          setLinkPasswordError(null);
                          resetFeedback();
                        }}
                      />
                    )}
                  </FormField>
                ) : null}

                <Button
                  type="submit"
                  variant="default"
                  size="sm"
                  loading={pending === 'link'}
                  disabled={isPending && pending !== 'link'}
                >
                  {copy.connectAction}
                </Button>
              </form>
            ) : (
              <form
                onSubmit={(event) => void handleDisconnectGoogle(event)}
                noValidate
                className="space-y-3 rounded-xl border border-border bg-primary-subtle p-4"
              >
                <Heading as="h3" role="card">
                  {copy.disconnectAction}
                </Heading>
                {!methods.canDisconnectGoogle ? (
                  <Alert variant="warning" title={copy.disconnectBlockedTitle}>
                    {copy.disconnectBlockedBody}
                  </Alert>
                ) : null}

                <FormField
                  id={`${fieldIdBase}-disconnect-password`}
                  label={copy.disconnectPasswordLabel}
                  description={copy.disconnectPasswordDescription}
                  error={disconnectPasswordError}
                >
                  {(fieldProps) => (
                    <Input
                      {...fieldProps}
                      type="password"
                      autoComplete="current-password"
                      disabled={isPending || !methods.canDisconnectGoogle}
                      value={disconnectPassword}
                      onChange={(event) => {
                        setDisconnectPassword(event.target.value);
                        setDisconnectPasswordError(null);
                        resetFeedback();
                      }}
                    />
                  )}
                </FormField>
                <Button
                  type="submit"
                  variant="destructive"
                  size="sm"
                  loading={pending === 'disconnect'}
                  disabled={
                    !methods.canDisconnectGoogle ||
                    (isPending && pending !== 'disconnect')
                  }
                >
                  {copy.disconnectAction}
                </Button>
              </form>
            )}

            {methods.canSetPassword ? (
              <form
                onSubmit={(event) => void handleSetPassword(event)}
                noValidate
                className="space-y-3 rounded-xl border border-border p-4"
              >
                <div className="space-y-0.5">
                  <Heading as="h3" role="card">
                    {copy.setPasswordTitle}
                  </Heading>
                  <Text role="supporting">{copy.setPasswordDescription}</Text>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField
                    id={`${fieldIdBase}-new-password`}
                    label={copy.setPasswordNewLabel}
                    required
                    error={
                      newPassword.length > 0 &&
                      newPassword.length < PASSWORD_MIN_LENGTH
                        ? copy.setPasswordMinLength
                        : newPassword.length > PASSWORD_MAX_LENGTH
                          ? copy.setPasswordMaxLength
                          : null
                    }
                  >
                    {(fieldProps) => (
                      <Input
                        {...fieldProps}
                        type="password"
                        autoComplete="new-password"
                        disabled={isPending}
                        value={newPassword}
                        onChange={(event) => {
                          setNewPassword(event.target.value);
                          setPasswordError(null);
                          resetFeedback();
                        }}
                      />
                    )}
                  </FormField>

                  <FormField
                    id={`${fieldIdBase}-confirm-password`}
                    label={copy.setPasswordConfirmLabel}
                    required
                    error={
                      confirmPassword.length > 0 &&
                      confirmPassword !== newPassword
                        ? copy.setPasswordMismatch
                        : null
                    }
                  >
                    {(fieldProps) => (
                      <Input
                        {...fieldProps}
                        type="password"
                        autoComplete="new-password"
                        disabled={isPending}
                        value={confirmPassword}
                        onChange={(event) => {
                          setConfirmPassword(event.target.value);
                          setPasswordError(null);
                          resetFeedback();
                        }}
                      />
                    )}
                  </FormField>
                </div>

                {passwordError ? (
                  <Alert variant="destructive">{passwordError}</Alert>
                ) : null}

                <Button
                  type="submit"
                  variant="outline"
                  size="sm"
                  loading={pending === 'setPassword'}
                  disabled={isPending && pending !== 'setPassword'}
                >
                  {copy.setPasswordAction}
                </Button>
              </form>
            ) : null}

            {actionError ? (
              <div className="space-y-3">
                <Alert variant="destructive">{actionError}</Alert>
                {needsReauth ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={pending === 'reauth'}
                    disabled={isPending && pending !== 'reauth'}
                    onClick={() => void handleReauthGoogle()}
                  >
                    {copy.reauthGoogleAction}
                  </Button>
                ) : null}
              </div>
            ) : null}

            {statusMessage ? (
              <Alert variant="success">{statusMessage}</Alert>
            ) : null}
          </>
        ) : null}
      </div>
    </SectionCard>
  );
}
