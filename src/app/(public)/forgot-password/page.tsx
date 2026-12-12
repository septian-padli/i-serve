import type { Metadata } from 'next';
import { AuthPage } from '@/features/application/auth-page';
import {
  resolveLocale,
  type PageSearchParams,
} from '@/features/application/locale';
import { redirectSignedInVisitor } from '@/features/application/public-session';

export const metadata: Metadata = {
  title: 'Forgot password',
};

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.locale);
  await redirectSignedInVisitor(locale);
  return <AuthPage mode="forgot-password" locale={locale} />;
}
