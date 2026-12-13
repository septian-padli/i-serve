import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { AuthPage } from '@/features/application/auth-page';
import { isGoogleOAuthConfigured } from '@/infrastructure/auth/google-identity';
import {
  resolveLocale,
  type PageSearchParams,
} from '@/features/application/locale';
import {
  hasInvitationContinuation,
  redirectSignedInVisitor,
} from '@/features/application/public-session';
import { classifyAuthLinkToken } from '@/features/auth-ui/token-state';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Lecturer invitation',
};

function firstValue(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }
  return value ?? null;
}

export default async function InvitePage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.locale);
  const token = firstValue(params.token);
  const hasToken = classifyAuthLinkToken(token) === 'unverifiable';
  const hasContinuation = hasInvitationContinuation(await cookies());
  // A real invitation link and a continuation cookie both keep the invite page
  // open for signed-in visitors. Only a visit with neither closes the auth
  // screens; the cookie is resolved by the client panel, not here.
  if (!hasToken && !hasContinuation) {
    await redirectSignedInVisitor(locale);
  }
  return (
    <AuthPage
      mode="invite"
      locale={locale}
      token={token}
      googleOAuthAvailable={isGoogleOAuthConfigured()}
    />
  );
}
