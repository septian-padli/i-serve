import type { Metadata } from 'next';
import { AuthPage } from '@/features/application/auth-page';
import {
  resolveLocale,
  type PageSearchParams,
} from '@/features/application/locale';
import { redirectSignedInVisitor } from '@/features/application/public-session';

export const metadata: Metadata = {
  title: 'Register',
};

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.locale);
  await redirectSignedInVisitor(locale);
  return <AuthPage mode="register" locale={locale} />;
}
