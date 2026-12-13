import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { AuthPage } from '@/features/application/auth-page';
import { isGoogleOAuthConfigured } from '@/infrastructure/auth/google-identity';
import {
  localeHref,
  resolveLocale,
  type PageSearchParams,
} from '@/features/application/locale';
import {
  hasInvitationContinuation,
  redirectSignedInVisitor,
} from '@/features/application/public-session';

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
  // An invited visitor must not create a Student account by accident. The
  // invite panel resolves the continuation cookie instead.
  if (hasInvitationContinuation(await cookies())) {
    redirect(localeHref('/invite', locale));
  }
  await redirectSignedInVisitor(locale);
  return (
    <AuthPage
      mode="register"
      locale={locale}
      googleOAuthAvailable={isGoogleOAuthConfigured()}
    />
  );
}
