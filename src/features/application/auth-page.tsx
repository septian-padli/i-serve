'use client';

import {
  AuthShell,
  LoginForm,
  RegisterForm,
  type LoginFormValues,
  type RegisterFormValues,
} from '@/features/auth-ui';
import { profileSchema } from '@/contracts/dto/profile';
import type { UiLocale } from '@/lib/ui/types';
import { DocumentLanguage } from './document-language';
import { localeHref } from './locale';

export function AuthPage({
  locale,
  mode,
}: {
  locale: UiLocale;
  mode: 'login' | 'register';
}) {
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
      throw new Error(
        locale === 'id'
          ? 'Akun belum dapat diakses. Coba masuk kembali.'
          : 'Account access is unavailable. Try signing in again.',
      );
    }
    const profile = profileSchema.parse(await current.json());
    window.location.assign(
      localeHref(profile.role === 'lecturer' ? '/admin' : '/app', locale),
    );
  }

  return (
    <AuthShell
      locale={locale}
      homeHref={localeHref('/', locale)}
      localeHrefBuilder={(next) => localeHref(`/${mode}`, next)}
    >
      <DocumentLanguage locale={locale} />
      {mode === 'login' ? (
        <LoginForm
          locale={locale}
          onSubmit={submit}
          registerHref={localeHref('/register', locale)}
        />
      ) : (
        <RegisterForm
          locale={locale}
          onSubmit={submit}
          loginHref={localeHref('/login', locale)}
        />
      )}
    </AuthShell>
  );
}
