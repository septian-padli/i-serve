import type { Metadata } from 'next';
import { AuthPage } from '@/features/application/auth-page';
import {
  resolveLocale,
  type PageSearchParams,
} from '@/features/application/locale';

export const metadata: Metadata = {
  title: 'Register',
};

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  const params = await searchParams;
  return <AuthPage mode="register" locale={resolveLocale(params.locale)} />;
}
