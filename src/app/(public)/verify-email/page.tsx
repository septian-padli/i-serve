import type { Metadata } from 'next';
import { AuthPage } from '@/features/application/auth-page';
import {
  resolveLocale,
  type PageSearchParams,
} from '@/features/application/locale';

export const metadata: Metadata = {
  title: 'Verify email',
};

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.locale);

  return (
    <AuthPage
      mode="verify-email"
      locale={locale}
      token={typeof params.token === 'string' ? params.token : null}
      result={typeof params.result === 'string' ? params.result : null}
      error={typeof params.error === 'string' ? params.error : null}
    />
  );
}
