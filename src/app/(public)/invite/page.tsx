import type { Metadata } from 'next';
import { AuthPage } from '@/features/application/auth-page';
import {
  resolveLocale,
  type PageSearchParams,
} from '@/features/application/locale';
import { redirectSignedInVisitor } from '@/features/application/public-session';
import { classifyAuthLinkToken } from '@/features/auth-ui/token-state';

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
  // A signed-in visitor must be able to accept a real invitation link, but
  // tokenless or malformed links keep closing auth screens to signed-in users.
  if (classifyAuthLinkToken(token) !== 'unverifiable') {
    await redirectSignedInVisitor(locale);
  }
  return <AuthPage mode="invite" locale={locale} token={token} />;
}
