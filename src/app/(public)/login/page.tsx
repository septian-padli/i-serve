import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { AuthPage } from '@/features/application/auth-page';
import { getServerEnvironment } from '@/infrastructure/config/env';
import { isGoogleOAuthConfigured } from '@/infrastructure/auth/google-identity';
import {
  resolveLocale,
  type PageSearchParams,
} from '@/features/application/locale';
import {
  hasInvitationContinuation,
  redirectSignedInInvitationVisitor,
  redirectSignedInVisitor,
} from '@/features/application/public-session';

export const metadata: Metadata = {
  title: 'Sign in',
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.locale);
  const hasContinuation = hasInvitationContinuation(await cookies());
  // The continuation cookie survives sign-in. A signed-in visitor resumes the
  // invitation instead of being sent to their workspace; an anonymous visitor
  // still sees the normal sign-in form.
  if (hasContinuation) {
    await redirectSignedInInvitationVisitor(locale);
  } else {
    await redirectSignedInVisitor(locale);
  }
  // `oauth=complete` is only a landing marker: a signed-in, active account is
  // already redirected above. An interrupted sign-in arrives as `oauth=error`
  // (our callback) or Better Auth's `error=<code>`; both become localized
  // notices above the form, never raw codes.
  const oauth = typeof params.oauth === 'string' ? params.oauth : null;
  const providerError = typeof params.error === 'string' ? params.error : null;
  // The guided link runs a password sign-in before Google authorization, so it
  // stays hidden when Google is unavailable or an invitation is in progress.
  const guidedLinkAvailable = isGoogleOAuthConfigured() && !hasContinuation;
  const linkIntent =
    params.link === 'google' && guidedLinkAvailable ? 'google' : null;
  return (
    <AuthPage
      mode="login"
      locale={locale}
      oauth={oauth}
      error={providerError}
      googleOAuthAvailable={isGoogleOAuthConfigured()}
      guidedLinkAvailable={guidedLinkAvailable}
      linkIntent={linkIntent}
      internalQaDisclosure={
        getServerEnvironment().ISERVE_INTERNAL_QA_DISCLOSURE
      }
    />
  );
}
