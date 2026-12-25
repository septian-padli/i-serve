'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Alert } from '@/components/ui/alert';
import {
  AuthOAuthNotice,
  AuthShell,
  CheckEmailPanel,
  ForgotPasswordForm,
  getAuthCopy,
  InternalQaNotice,
  InvitePanel,
  LoginForm,
  RegisterForm,
  ResetPasswordForm,
  VerificationRequiredPanel,
  VerifyEmailPanel,
  registrationUnavailableError,
  type AuthSubmitResult,
  type LoginFormValues,
  type RecoveryFormValues,
  type RegisterFormValues,
  type ResetFormValues,
} from '@/features/auth-ui';
import { invitationClient } from '@/features/identity/invitation-client';
import { profileSchema } from '@/contracts/dto/profile';
import type { UiLocale } from '@/lib/ui/types';
import { publishSessionEnded } from '@/lib/query/cache-sync';
import { DocumentLanguage } from './document-language';
import { localeHref } from './locale';

export type AuthPageMode =
  | 'login'
  | 'register'
  | 'forgot-password'
  | 'reset-password'
  | 'invite'
  | 'verify-email';

export interface AuthPageProps {
  locale: UiLocale;
  mode: AuthPageMode;
  token?: string | null;
  result?: string | null;
  error?: string | null;
  /** `oauth=complete` is a landing marker; `oauth=error` shows a notice. */
  oauth?: string | null;
  /** Google OAuth provider credentials are configured for this deployment. */
  googleOAuthAvailable?: boolean;
  /** The guided link is reachable from this page (Google configured, no continuation). */
  guidedLinkAvailable?: boolean;
  /** `google` only while the visitor asked to connect Google to an existing account. */
  linkIntent?: 'google' | null;
  /** Show the bilingual internal QA disclosure for seeded QA workspaces. */
  internalQaDisclosure?: boolean;
}

const FLOW_PATHS: Record<AuthPageMode, string> = {
  login: '/login',
  register: '/register',
  'forgot-password': '/forgot-password',
  'reset-password': '/reset-password',
  invite: '/invite',
  'verify-email': '/verify-email',
};

function flowHref(
  mode: AuthPageMode,
  locale: UiLocale,
  token?: string | null,
): string {
  const base = localeHref(FLOW_PATHS[mode], locale);
  return token ? `${base}&token=${encodeURIComponent(token)}` : base;
}

function verifyEmailHref(
  locale: UiLocale,
  params: {
    token?: string | null;
    result?: string | null;
    error?: string | null;
  },
): string {
  const query = new URLSearchParams({ locale });
  if (params.token) query.set('token', params.token);
  if (params.result) query.set('result', params.result);
  if (params.error) query.set('error', params.error);
  return `/verify-email?${query.toString()}`;
}

export function AuthPage({
  locale,
  mode,
  token = null,
  result = null,
  error = null,
  oauth = null,
  googleOAuthAvailable = false,
  guidedLinkAvailable = false,
  linkIntent = null,
  internalQaDisclosure = false,
}: AuthPageProps) {
  const copy = getAuthCopy(locale);
  const router = useRouter();
  const [checkEmailAddress, setCheckEmailAddress] = React.useState<
    string | null
  >(null);
  const [unverifiedEmail, setUnverifiedEmail] = React.useState<string | null>(
    null,
  );

  /**
   * Starts the server-chosen Google authorization. The API decides the
   * same-origin return path from the intent; the browser only follows the URL
   * it receives, so no client URL is ever trusted as a redirect target.
   */
  async function startGoogleSignIn(): Promise<AuthSubmitResult<never>> {
    const copy = getAuthCopy(locale);
    const intent =
      mode === 'register'
        ? 'sign_up'
        : mode === 'invite'
          ? 'invite'
          : 'sign_in';

    try {
      const response = await fetch('/api/v1/auth/google/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intent, locale }),
      });

      if (!response.ok) {
        return { ok: false, error: copy.oauth.startFailed };
      }

      const body = (await response.json().catch(() => null)) as {
        url?: unknown;
      } | null;

      if (body === null || typeof body.url !== 'string' || body.url === '') {
        return { ok: false, error: copy.oauth.startFailed };
      }

      window.location.assign(body.url);
      return { ok: true };
    } catch {
      return { ok: false, error: copy.oauth.startFailed };
    }
  }
  async function submit(
    values: LoginFormValues | RegisterFormValues,
  ): Promise<AuthSubmitResult<'email' | 'password'>> {
    const normalizedEmail = values.email.trim().toLowerCase();

    if (mode === 'register') {
      const response = await fetch('/api/auth/sign-up/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });

      if (!response.ok) {
        const unavailable = registrationUnavailableError(
          response.status,
          getAuthCopy(locale),
        );
        if (unavailable) return { ok: false, error: unavailable };
        return {
          ok: false,
          error:
            locale === 'id'
              ? 'Tidak dapat mendaftar. Periksa isian atau gunakan alamat email lain.'
              : 'Unable to register. Check your details or use another email address.',
        };
      }

      // Sign-up no longer issues a session while verification is required. The
      // account exists, so show the check-email state instead of navigating.
      setCheckEmailAddress(normalizedEmail);
      return;
    }

    const response = await fetch('/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
    });

    if (!response.ok) {
      if (response.status === 403) {
        const body = await response
          .clone()
          .json()
          .catch(() => null);
        if (
          body !== null &&
          typeof body === 'object' &&
          'message' in body &&
          body.message === 'Email not verified'
        ) {
          setUnverifiedEmail(normalizedEmail);
          return { ok: false, error: '' };
        }
      }
      return {
        ok: false,
        error:
          locale === 'id'
            ? 'Tidak dapat masuk. Periksa kredensial dan status akun Anda.'
            : 'Unable to sign in. Check your credentials and account status.',
      };
    }

    const current = await fetch('/api/v1/me', { cache: 'no-store' });
    if (!current.ok) {
      await fetch('/api/auth/sign-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      }).catch(() => null);
      publishSessionEnded();

      return {
        ok: false,
        error:
          locale === 'id'
            ? 'Akun belum dapat diakses. Coba masuk kembali.'
            : 'Account access is unavailable. Try signing in again.',
      };
    }

    const profile = profileSchema.parse(await current.json());

    // The guided link establishes the session first, then starts Google
    // authorization from that authenticated session. Google never links an
    // existing account without this completed sign-in.
    if (mode === 'login' && linkIntent === 'google' && 'password' in values) {
      const linkResponse = await fetch(
        '/api/v1/account/sign-in-methods/google/link',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        },
      );

      if (linkResponse.ok) {
        const body = (await linkResponse.json().catch(() => null)) as {
          url?: unknown;
        } | null;
        if (body !== null && typeof body.url === 'string' && body.url !== '') {
          window.location.assign(body.url);
          return;
        }
      }

      // Session is established but linking did not start; open settings with a
      // recovery marker so the card explains that nothing changed and retry.
      const settingsPath = localeHref(
        profile.role === 'lecturer' ? '/admin/settings' : '/app/settings',
        profile.preferredLocale ?? locale,
      );
      router.replace(`${settingsPath}&link=failed`);
      return;
    }

    // A sign-in that carries an invitation continuation resumes the invitation
    // flow instead of opening the workspace. The invite panel resolves the
    // context and handles any signed-in account mismatch.
    try {
      await invitationClient.getContext();
      window.location.assign(
        localeHref('/invite', profile.preferredLocale ?? locale),
      );
      return;
    } catch {
      // No usable continuation; keep the normal role-based redirect.
    }

    window.location.assign(
      localeHref(
        profile.role === 'lecturer' ? '/admin' : '/app',
        profile.preferredLocale ?? locale,
      ),
    );
  }

  async function submitRecovery(
    values: RecoveryFormValues,
  ): Promise<AuthSubmitResult<'email'>> {
    const copy = getAuthCopy(locale);
    const response = await fetch('/api/auth/request-password-reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: values.email }),
    });

    if (response.status === 429) {
      return {
        ok: false,
        error: copy.common.cooldownBody,
        errorCode: 'COOLDOWN',
      };
    }

    if (!response.ok) {
      return { ok: false, error: copy.common.unexpectedError };
    }

    return { ok: true };
  }

  async function submitReset(
    values: ResetFormValues,
  ): Promise<AuthSubmitResult<'password' | 'confirmPassword'>> {
    const copy = getAuthCopy(locale);
    const response = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        newPassword: values.password,
        token: (token ?? '').trim() || undefined,
      }),
    });

    if (response.ok) {
      return { ok: true };
    }

    if (response.status === 429) {
      return {
        ok: false,
        error: copy.common.cooldownBody,
        errorCode: 'COOLDOWN',
      };
    }

    if (response.status === 400) {
      const body = (await response.json().catch(() => null)) as {
        code?: unknown;
      } | null;
      if (body?.code === 'INVALID_TOKEN' || body?.code === 'USER_NOT_FOUND') {
        return {
          ok: false,
          error: copy.reset.invalidBody,
          errorCode: 'INVALID_TOKEN',
        };
      }
    }

    return { ok: false, error: copy.common.unexpectedError };
  }
  const authHrefBuilder = (next: UiLocale): string => {
    const href =
      mode === 'verify-email'
        ? verifyEmailHref(next, { token, result, error })
        : flowHref(mode, next, token);
    // A locale switch keeps the guided link intent while it is still active.
    return mode === 'login' && linkIntent === 'google'
      ? `${href}&link=google`
      : href;
  };

  return (
    <AuthShell
      locale={locale}
      homeHref={localeHref('/', locale)}
      onLocaleChange={(next) => router.push(authHrefBuilder(next))}
      localeHrefBuilder={authHrefBuilder}
      illustration={mode === 'register' ? 'registration' : 'auth'}
    >
      <DocumentLanguage locale={locale} />
      {internalQaDisclosure ? (
        <div className="mb-4">
          <InternalQaNotice locale={locale} />
        </div>
      ) : null}
      {mode === 'verify-email' ? (
        <VerifyEmailPanel
          locale={locale}
          token={token}
          result={result}
          error={error}
          loginHref={localeHref('/login', locale)}
        />
      ) : mode === 'register' && checkEmailAddress ? (
        <CheckEmailPanel
          locale={locale}
          email={checkEmailAddress}
          loginHref={localeHref('/login', locale)}
        />
      ) : mode === 'login' && unverifiedEmail ? (
        <VerificationRequiredPanel
          locale={locale}
          email={unverifiedEmail}
          loginHref={localeHref('/login', locale)}
        />
      ) : mode === 'login' ? (
        <LoginForm
          locale={locale}
          onSubmit={submit}
          registerHref={localeHref('/register', locale)}
          forgotPasswordHref={localeHref('/forgot-password', locale)}
          inviteHref={localeHref('/invite', locale)}
          capabilities={{ googleOAuthAvailable }}
          onGoogleSignIn={googleOAuthAvailable ? startGoogleSignIn : undefined}
          oauthNotice={
            <>
              {linkIntent === 'google' ? (
                <Alert variant="info" title={copy.oauth.guidedLinkTitle}>
                  {copy.oauth.guidedLinkBody}
                </Alert>
              ) : null}
              <AuthOAuthNotice
                locale={locale}
                code={error}
                oauthError={oauth === 'error'}
                guidedLinkHref={
                  guidedLinkAvailable
                    ? `${localeHref('/login', locale)}&link=google`
                    : undefined
                }
              />
            </>
          }
        />
      ) : mode === 'register' ? (
        <RegisterForm
          locale={locale}
          onSubmit={submit}
          loginHref={localeHref('/login', locale)}
          inviteHref={localeHref('/invite', locale)}
          capabilities={{ googleOAuthAvailable }}
          onGoogleSignIn={googleOAuthAvailable ? startGoogleSignIn : undefined}
        />
      ) : mode === 'forgot-password' ? (
        <ForgotPasswordForm
          locale={locale}
          onSubmit={submitRecovery}
          loginHref={localeHref('/login', locale)}
        />
      ) : mode === 'reset-password' ? (
        <ResetPasswordForm
          locale={locale}
          token={token}
          onSubmit={submitReset}
          loginHref={localeHref('/login', locale)}
          forgotPasswordHref={localeHref('/forgot-password', locale)}
        />
      ) : (
        <InvitePanel
          locale={locale}
          token={token}
          loginHref={localeHref('/login', locale)}
          homeHref={localeHref('/', locale)}
          googleOAuthAvailable={googleOAuthAvailable}
          onGoogleSignIn={googleOAuthAvailable ? startGoogleSignIn : undefined}
        />
      )}
    </AuthShell>
  );
}
