import type { Metadata } from 'next';
import { AuthPage } from '@/features/application/auth-page';
import {
  resolveLocale,
  type PageSearchParams,
} from '@/features/application/locale';

export const metadata: Metadata = {
  title: 'Forgot password',
};

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  const params = await searchParams;
  return (
    <AuthPage mode="forgot-password" locale={resolveLocale(params.locale)} />
  );
}
