'use client';

import { useRouter } from 'next/navigation';
import {
  AuthShell,
  ForgotPasswordForm,
  getAuthCopy,
  InvitePanel,
  LoginForm,
  RegisterForm,
  ResetPasswordForm,
  type AuthSubmitResult,
  type LoginFormValues,
  type RecoveryFormValues,
  type RegisterFormValues,
  type ResetFormValues,
} from '@/features/auth-ui';
import { invitationClient } from '@/features/identity/invitation-client';
import { profileSchema } from '@/contracts/dto/profile';
import type { UiLocale } from '@/lib/ui/types';
import { DocumentLanguage } from './document-language';
import { localeHref } from './locale';

export type AuthPageMode =
  'login' | 'register' | 'forgot-password' | 'reset-password' | 'invite';

export interface AuthPageProps {
  locale: UiLocale;
  mode: AuthPageMode;
  token?: string | null;
}

const FLOW_PATHS: Record<AuthPageMode, string> = {
  login: '/login',
  register: '/register',
  'forgot-password': '/forgot-password',
  'reset-password': '/reset-password',
  invite: '/invite',
};

function flowHref(
  mode: AuthPageMode,
  locale: UiLocale,
  token?: string | null,
): string {
  const base = localeHref(FLOW_PATHS[mode], locale);
  return token ? `${base}&token=${encodeURIComponent(token)}` : base;
}

export function AuthPage({ locale, mode, token = null }: AuthPageProps) {
  const router = useRouter();

  async function submit(values: LoginFormValues | RegisterFormValues) {
    const response = await fetch(
      `/api/auth/${mode === 'register' ? 'sign-up/email' : 'sign-in/email'}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      },
    );

    if (!response.ok) {
      throw new Error(
        locale === 'id'
          ? mode === 'login'
            ? 'Tidak dapat masuk. Periksa kredensial dan status akun Anda.'
            : 'Tidak dapat mendaftar. Periksa isian atau gunakan alamat email lain.'
          : mode === 'login'
            ? 'Unable to sign in. Check your credentials and account status.'
            : 'Unable to register. Check your details or use another email address.',
      );
    }

    const current = await fetch('/api/v1/me', { cache: 'no-store' });
    if (!current.ok) {
      await fetch('/api/auth/sign-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      }).catch(() => null);

      throw new Error(
        locale === 'id'
          ? 'Akun belum dapat diakses. Coba masuk kembali.'
          : 'Account access is unavailable. Try signing in again.',
      );
    }

    const profile = profileSchema.parse(await current.json());

    // A sign-in that carries an invitation continuation resumes the invitation
    // flow instead of opening the workspace. The invite panel resolves the
    // context and handles any signed-in account mismatch.
    if (mode === 'login') {
      try {
        await invitationClient.getContext();
        window.location.assign(
          localeHref('/invite', profile.preferredLocale ?? locale),
        );
        return;
      } catch {
        // No usable continuation; keep the normal role-based redirect.
      }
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

  return (
    <AuthShell
      locale={locale}
      homeHref={localeHref('/', locale)}
      onLocaleChange={(next) => router.push(flowHref(mode, next, token))}
      localeHrefBuilder={(next) => flowHref(mode, next, token)}
      illustration={mode === 'register' ? 'registration' : 'auth'}
    >
      <DocumentLanguage locale={locale} />
      {mode === 'login' ? (
        <LoginForm
          locale={locale}
          onSubmit={submit}
          registerHref={localeHref('/register', locale)}
          forgotPasswordHref={localeHref('/forgot-password', locale)}
          inviteHref={localeHref('/invite', locale)}
        />
      ) : mode === 'register' ? (
        <RegisterForm
          locale={locale}
          onSubmit={submit}
          loginHref={localeHref('/login', locale)}
          inviteHref={localeHref('/invite', locale)}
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
        />
      )}
    </AuthShell>
  );
}
