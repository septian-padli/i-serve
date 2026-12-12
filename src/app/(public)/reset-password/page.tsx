import type { Metadata } from 'next';
import { AuthPage } from '@/features/application/auth-page';
import {
  resolveLocale,
  type PageSearchParams,
} from '@/features/application/locale';
import { redirectSignedInVisitor } from '@/features/application/public-session';

export const metadata: Metadata = {
  title: 'Reset password',
};

function firstValue(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }
  return value ?? null;
}

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.locale);
  await redirectSignedInVisitor(locale);
  return (
    <AuthPage
      mode="reset-password"
      locale={locale}
      token={firstValue(params.token)}
    />
  );
}
